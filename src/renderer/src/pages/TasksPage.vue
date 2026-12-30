<script setup lang="ts">
/**
 * Tasks page: Linear-style status-grouped list with filters, quick capture, keyboard shortcuts and
 * an overlay detail panel.
 *
 * Every mutation persists through useTasks and replaces the local DTO; a failure reloads the list so
 * the UI never keeps an optimistic value the database rejected. `C` opens quick capture unless the
 * user is typing, and Escape unwinds the composer before the detail panel.
 */

import type { ProjectDto, TaskDto, TaskFilter, TaskStatus, TaskUpdateInput } from '@shared/types'
import PageHeader from '@renderer/components/layout/PageHeader.vue'
import TaskDetailPanel from '@renderer/components/tasks/TaskDetailPanel.vue'
import TaskRow from '@renderer/components/tasks/TaskRow.vue'
import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import ConfirmDialog from '@renderer/components/ui/ConfirmDialog.vue'
import EmptyState from '@renderer/components/ui/EmptyState.vue'
import IconButton from '@renderer/components/ui/IconButton.vue'
import Input from '@renderer/components/ui/Input.vue'
import Kbd from '@renderer/components/ui/Kbd.vue'
import SegmentedControl from '@renderer/components/ui/SegmentedControl.vue'
import { useProjects } from '@renderer/composables/useProjects'
import { useTasks } from '@renderer/composables/useTasks'
import { useToast } from '@renderer/composables/useToast'
import { ApiError } from '@renderer/lib/api'
import { TASK_STATUS_META } from '@renderer/lib/tasks'
import { isTaskFilter, TASK_FILTERS, TASK_STATUSES, TASK_TITLE_MAX_LENGTH } from '@shared/types'
import { toLocalDateKey } from '@shared/utils/date'
import { matchesTaskFilter, taskDueToday } from '@shared/utils/task'
import { useIntervalFn, useStorage } from '@vueuse/core'
import { ChevronRight, ListTodo, Plus } from 'lucide-vue-next'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const toast = useToast()
const { tasks, loading, error, load, create, update, remove } = useTasks()
const {
  projects,
  loading: projectsLoading,
  revision: projectsRevision,
  load: loadProjects,
} = useProjects()

const currentProjectId = computed<string | null>(() => {
  const projectId = route.params.projectId
  return typeof projectId === 'string'
    ? projectId
    : null
})
const currentProject = computed<ProjectDto | null>(() =>
  projects.value.find(project => project.id === currentProjectId.value) ?? null)
const pageTitle = computed(() => {
  const project = currentProject.value
  return project
    ? project.name || t('app.projects.defaultName')
    : t('app.pages.tasks')
})

const todayKey = ref(toLocalDateKey(new Date()))
useIntervalFn(() => {
  todayKey.value = toLocalDateKey(new Date())
}, 1000)

const filterStorage = useStorage<string>('lamp:tasks-filter', 'all')
const filter = computed<TaskFilter>(() => isTaskFilter(filterStorage.value)
  ? filterStorage.value
  : 'all')
const filterSelection = computed<string>({
  get: () => filter.value,
  set: (value) => {
    if (isTaskFilter(value)) {
      filterStorage.value = value
    }
  },
})
const filterOptions = computed(() => TASK_FILTERS.map(value => ({
  value,
  label: value === 'all'
    ? t('app.tasks.filters.all')
    : t(`app.tasks.status.${value}`),
})))

const QUICK_FILTERS = ['urgent', 'today', 'starred'] as const
type TaskQuickFilter = (typeof QUICK_FILTERS)[number]
type TaskQuickFilterValue = TaskQuickFilter | 'none'

function isTaskQuickFilter(value: unknown): value is TaskQuickFilter {
  return typeof value === 'string' && (QUICK_FILTERS as readonly string[]).includes(value)
}

const quickFilterStorage = useStorage<string>('lamp:tasks-quick-filter', 'none')
const quickFilter = computed<TaskQuickFilterValue>(() => {
  const value = quickFilterStorage.value
  return isTaskQuickFilter(value)
    ? value
    : 'none'
})
const quickFilterSelection = computed<string>({
  get: () => quickFilter.value,
  set: (value) => {
    if (value === '') {
      quickFilterStorage.value = 'none'
    }
    else if (isTaskQuickFilter(value)) {
      quickFilterStorage.value = value
    }
  },
})
const quickFilterOptions = computed(() => QUICK_FILTERS.map(value => ({
  value,
  label: value === 'urgent'
    ? t('app.tasks.priority.urgent')
    : value === 'today'
      ? t('app.tasks.due.today')
      : t('app.tasks.filters.starred'),
})))

const collapsed = ref<Record<TaskStatus, boolean>>({
  todo: false,
  in_progress: false,
  done: true,
  canceled: true,
})

watch(filter, (value) => {
  if (value !== 'all') {
    collapsed.value[value] = false
  }
}, { immediate: true })

function matchesQuickFilter(task: TaskDto): boolean {
  if (quickFilter.value === 'urgent') {
    return task.priority === 4
  }
  if (quickFilter.value === 'today') {
    return taskDueToday(task, todayKey.value)
  }
  if (quickFilter.value === 'starred') {
    return task.starred
  }
  return true
}

const projectTasks = computed(() => tasks.value.filter(task =>
  task.projectId === currentProjectId.value))

const visibleTasks = computed(() => projectTasks.value.filter(task =>
  matchesTaskFilter(task, filter.value) && matchesQuickFilter(task)))

const groups = computed(() => TASK_STATUSES
  .map(status => ({
    status,
    items: visibleTasks.value.filter(task => task.status === status),
  }))
  .filter(group => group.items.length > 0))

const selectedId = ref<string | null>(null)
const selectedTask = computed<TaskDto | null>(() =>
  tasks.value.find(task => task.id === selectedId.value) ?? null)

const composing = ref(false)
const composerDraft = ref('')
const creating = ref(false)
const composerInput = ref<InstanceType<typeof Input> | null>(null)

const deleteTarget = ref<TaskDto | null>(null)
const deleteOpen = ref(false)
const deleteError = ref<{ cause: unknown } | null>(null)
const deleting = ref(false)

onMounted(() => {
  void loadProjects().then(() => load())
  window.addEventListener('keydown', onKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
})

watch([projects, currentProjectId], ([items, projectId]) => {
  if (items.length === 0) {
    return
  }
  if (!projectId || !items.some(project => project.id === projectId)) {
    void router.replace({
      name: 'tasks',
      params: { projectId: items[0].id },
    })
  }
}, { immediate: true })

watch(currentProjectId, () => {
  selectedId.value = null
})

watch(projectsRevision, () => {
  void load()
})

function failureMessage(cause: unknown): string {
  const name = cause instanceof ApiError
    ? cause.data.name
    : 'INTERNAL_ERROR'
  switch (name) {
    case 'INVALID_TASK_INPUT':
    case 'TASK_NOT_FOUND':
    case 'STORE_WRITE_FAILED':
      return t(`app.tasks.errors.${name}`)
    default:
      return t('app.tasks.errors.INTERNAL_ERROR')
  }
}

function showFailure(cause: unknown, title = t('app.tasks.opFailed')): void {
  toast.show({
    tone: 'error',
    title,
    description: failureMessage(cause),
  })
}

watch(error, (failure) => {
  if (failure) {
    showFailure(failure.cause, t('app.tasks.loadError'))
  }
})

async function applyUpdate(task: TaskDto, input: TaskUpdateInput): Promise<void> {
  try {
    await update(task.id, input)
  }
  catch (cause) {
    showFailure(cause)
    await load()
  }
}

function updateSelected(input: TaskUpdateInput): void {
  const task = selectedTask.value
  if (task) {
    void applyUpdate(task, input)
  }
}

async function openComposer(): Promise<void> {
  composing.value = true
  await nextTick()
  composerInput.value?.focus()
}

function closeComposer(): void {
  composing.value = false
  composerDraft.value = ''
}

async function addTask(): Promise<void> {
  const projectId = currentProjectId.value
  if (projectId === null) {
    return
  }
  const title = composerDraft.value.trim()
  if (title === '' || creating.value) {
    return
  }
  creating.value = true
  try {
    const created = await create({ projectId, title })
    composerDraft.value = ''
    if (!matchesTaskFilter(created, filter.value)) {
      filterStorage.value = 'all'
    }
    if (!matchesQuickFilter(created)) {
      quickFilterStorage.value = 'none'
    }
    await nextTick()
    composerInput.value?.focus()
  }
  catch (cause) {
    showFailure(cause)
  }
  finally {
    creating.value = false
  }
}

function isGroupExpanded(status: TaskStatus): boolean {
  return !collapsed.value[status]
}

function toggleGroup(status: TaskStatus): void {
  collapsed.value[status] = !collapsed.value[status]
}

function requestRemove(task: TaskDto): void {
  deleteTarget.value = task
  deleteError.value = null
  deleteOpen.value = true
}

async function confirmDelete(): Promise<void> {
  const target = deleteTarget.value
  if (!target || deleting.value) {
    return
  }
  deleting.value = true
  deleteError.value = null
  try {
    await remove(target.id)
    if (selectedId.value === target.id) {
      selectedId.value = null
    }
    deleteOpen.value = false
    deleteTarget.value = null
    toast.show({
      tone: 'success',
      title: t('app.tasks.deleted'),
    })
  }
  catch (cause) {
    deleteError.value = { cause }
    showFailure(cause)
  }
  finally {
    deleting.value = false
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false
  }
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey || deleteOpen.value) {
    return
  }
  if (event.key === 'Escape') {
    if (composing.value) {
      closeComposer()
      return
    }
    if (selectedId.value !== null) {
      selectedId.value = null
    }
    return
  }
  if (event.key.toLowerCase() === 'c' && !isEditableTarget(event.target) && selectedId.value === null) {
    event.preventDefault()
    void openComposer()
  }
}
</script>

<template>
  <div class="h-full min-h-0 overflow-hidden">
    <div class="relative mx-auto flex h-full w-full max-w-[1100px] flex-col gap-4 px-8 py-6">
      <PageHeader :title="pageTitle" />

      <div class="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          v-model="filterSelection"
          :options="filterOptions"
          size="sm"
          :aria-label="t('app.tasks.filterAria')"
        />

        <div class="flex flex-wrap items-center gap-2">
          <SegmentedControl
            v-model="quickFilterSelection"
            :options="quickFilterOptions"
            size="sm"
            clearable
            :aria-label="t('app.tasks.quickFilterAria')"
          />
          <IconButton
            :label="t('app.tasks.newTask')"
            variant="primary"
            class="size-8"
            @click="openComposer"
          >
            <Plus class="size-4" :stroke-width="1.8" />
          </IconButton>
        </div>
      </div>

      <form
        v-if="composing"
        class="flex shrink-0 items-center gap-2"
        @submit.prevent="addTask"
      >
        <Input
          ref="composerInput"
          v-model="composerDraft"
          :maxlength="TASK_TITLE_MAX_LENGTH"
          :readonly="creating"
          :placeholder="t('app.tasks.composerPlaceholder')"
          :aria-label="t('app.tasks.composerPlaceholder')"
          class="flex-1"
          @keydown.esc.stop="closeComposer"
        />
        <span class="hidden items-center gap-1 text-[12px] text-muted sm:flex">
          <Kbd>{{ t('app.tasks.composerKey') }}</Kbd>
          {{ t('app.tasks.composerHint') }}
        </span>
        <Button type="button" variant="ghost" @click="closeComposer">
          {{ t('app.tasks.composerCancel') }}
        </Button>
        <Button
          type="submit"
          variant="primary"
          :disabled="creating || composerDraft.trim() === ''"
        >
          {{ t('app.tasks.composerSubmit') }}
        </Button>
      </form>

      <div class="min-h-0 flex-1 overflow-y-auto pr-1">
        <div v-if="(loading || projectsLoading) && projectTasks.length === 0" class="text-[14px] text-muted">
          {{ t('app.common.loading') }}
        </div>

        <Alert
          v-else-if="error"
          tone="error"
          :title="t('app.tasks.loadError')"
          :message="failureMessage(error.cause)"
        >
          <Button variant="outline" size="sm" class="mt-3" @click="load">
            {{ t('app.tasks.retry') }}
          </Button>
        </Alert>

        <EmptyState
          v-else-if="projectTasks.length === 0"
          :title="t('app.tasks.emptyTitle')"
          :description="t('app.tasks.emptyDescription')"
        >
          <template #icon>
            <ListTodo class="size-[18px]" :stroke-width="1.8" />
          </template>
          <template #action>
            <Button variant="primary" size="sm" @click="openComposer">
              <Plus class="size-4" :stroke-width="1.8" />
              {{ t('app.tasks.newTask') }}
            </Button>
          </template>
        </EmptyState>

        <p v-else-if="groups.length === 0" class="py-10 text-center text-[13px] text-muted">
          {{ t('app.tasks.filterEmpty') }}
        </p>

        <div v-else class="flex flex-col gap-4">
          <section v-for="group in groups" :key="group.status">
            <button
              type="button"
              class="flex h-10 w-full cursor-pointer items-center gap-2 rounded-lg bg-surface-2 px-2.5 text-left transition-colors hover:bg-default-hover"
              :aria-expanded="isGroupExpanded(group.status)"
              @click="toggleGroup(group.status)"
            >
              <ChevronRight
                class="size-4 shrink-0 text-muted transition-transform"
                :class="isGroupExpanded(group.status) ? 'rotate-90' : undefined"
                :stroke-width="1.8"
              />
              <component
                :is="TASK_STATUS_META[group.status].icon"
                class="size-4 shrink-0"
                :class="TASK_STATUS_META[group.status].className"
                :stroke-width="1.8"
              />
              <span class="text-[14px] font-semibold text-ink">
                {{ t(`app.tasks.status.${group.status}`) }}
              </span>
              <span class="rounded-md bg-surface px-1.5 py-0.5 text-[12px] font-medium tabular-nums text-muted">
                {{ group.items.length }}
              </span>
            </button>

            <ul v-if="isGroupExpanded(group.status)" class="flex flex-col">
              <TaskRow
                v-for="task in group.items"
                :key="task.id"
                :task="task"
                :today-key="todayKey"
                @select="selectedId = task.id"
                @update="input => applyUpdate(task, input)"
                @remove="requestRemove(task)"
              />
            </ul>
          </section>
        </div>
      </div>

      <TaskDetailPanel
        v-if="selectedTask"
        :key="selectedTask.id"
        :task="selectedTask"
        :today-key="todayKey"
        @close="selectedId = null"
        @update="updateSelected"
        @remove="requestRemove(selectedTask)"
      />
    </div>

    <ConfirmDialog
      v-model:open="deleteOpen"
      :title="t('app.tasks.confirmDelete.title')"
      :message="t('app.tasks.confirmDelete.message')"
      :confirm-text="t('app.tasks.confirmDelete.confirm')"
      :loading="deleting"
      :error="deleteError ? failureMessage(deleteError.cause) : ''"
      @confirm="confirmDelete"
    />
  </div>
</template>
