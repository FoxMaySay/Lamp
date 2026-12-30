<script setup lang="ts">
/**
 * Primary navigation: brand, current inspiration, tasks with their project menu, calendar, plus
 * statistics and settings.
 *
 * Projects are created inline under Tasks, renamed and deleted through their context menu, and can
 * be moved to the front without adding a pin indicator or changing their color.
 */

import type { ProjectDto } from '@shared/types'
import type { Component, ComponentPublicInstance } from 'vue'
import lampLogo from '@renderer/assets/lamp-logo.png'
import ConfirmDialog from '@renderer/components/ui/ConfirmDialog.vue'
import Input from '@renderer/components/ui/Input.vue'
import Tooltip from '@renderer/components/ui/Tooltip.vue'
import { useProjects } from '@renderer/composables/useProjects'
import { useToast } from '@renderer/composables/useToast'
import { ApiError } from '@renderer/lib/api'
import { PROJECT_NAME_MAX_LENGTH } from '@shared/types'
import {
  ArrowUpToLine,
  CalendarDays,
  ChartColumn,
  Check,
  Lightbulb,
  ListTodo,
  Loader2,
  Pencil,
  Plus,
  Settings2,
  Trash2,
  X,
} from 'lucide-vue-next'
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuRoot,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from 'reka-ui'
import { nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRouter } from 'vue-router'

interface NavItem {
  to: string
  labelKey: string
  icon: Component
}

const { t } = useI18n()
const router = useRouter()
const toast = useToast()
const {
  projects,
  loading: projectsLoading,
  error: projectsError,
  load: loadProjects,
  create,
  rename,
  pin,
  remove,
} = useProjects()

const inspirationItem: NavItem = {
  to: '/inspiration',
  labelKey: 'app.nav.inspiration',
  icon: Lightbulb,
}
const calendarItem: NavItem = {
  to: '/calendar',
  labelKey: 'app.nav.calendar',
  icon: CalendarDays,
}
const statsItem: NavItem = { to: '/stats', labelKey: 'app.nav.stats', icon: ChartColumn }
const settingsItem: NavItem = { to: '/settings', labelKey: 'app.nav.settings', icon: Settings2 }

const navClass
  = 'flex h-10 items-center gap-3 rounded-lg px-2.5 text-[14px] text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink'
const navActiveClass = 'bg-accent-soft text-accent-soft-foreground hover:bg-accent-soft hover:text-accent-soft-foreground'
const projectClass
  = 'flex h-9 items-center rounded-lg pl-10 pr-2.5 text-[14px] text-muted transition-colors hover:bg-surface-2 hover:text-ink'
const projectActiveClass
  = 'bg-accent-faint text-accent-soft-foreground hover:bg-accent-faint hover:text-accent-soft-foreground'

const composerOpen = ref(false)
const projectDraft = ref('')
const projectInput = ref<InstanceType<typeof Input> | null>(null)
const creating = ref(false)
const editingProjectId = ref<string | null>(null)
const renameDraft = ref('')
const renameInput = ref<InstanceType<typeof Input> | null>(null)
const busyProjectId = ref<string | null>(null)
const deleteTarget = ref<ProjectDto | null>(null)
const deleteOpen = ref(false)
const deleting = ref(false)
const deleteError = ref('')

onMounted(() => {
  void loadProjects()
})

watch(projectsError, (failure) => {
  if (failure) {
    showFailure(failure.cause, t('app.projects.loadError'))
  }
})

function projectName(project: ProjectDto): string {
  return project.name || t('app.projects.defaultName')
}

function failureMessage(cause: unknown): string {
  const name = cause instanceof ApiError
    ? cause.data.name
    : 'INTERNAL_ERROR'
  switch (name) {
    case 'INVALID_PROJECT_INPUT':
      return t('app.projects.errors.INVALID_PROJECT_INPUT')
    case 'PROJECT_NOT_FOUND':
      return t('app.projects.errors.PROJECT_NOT_FOUND')
    case 'STORE_WRITE_FAILED':
      return t('app.projects.errors.STORE_WRITE_FAILED')
    default:
      return t('app.projects.errors.INTERNAL_ERROR')
  }
}

function showFailure(cause: unknown, title = t('app.projects.operationFailed')): void {
  toast.show({
    tone: 'error',
    title,
    description: failureMessage(cause),
  })
}

async function openComposer(): Promise<void> {
  composerOpen.value = true
  await nextTick()
  projectInput.value?.focus()
}

function closeComposer(): void {
  if (creating.value) {
    return
  }
  composerOpen.value = false
  projectDraft.value = ''
}

function setRenameInput(input: Element | ComponentPublicInstance | null): void {
  renameInput.value = input as InstanceType<typeof Input> | null
}

async function submitProject(): Promise<void> {
  const name = projectDraft.value.trim()
  if (name === '' || creating.value) {
    return
  }
  creating.value = true
  try {
    const created = await create({ name })
    composerOpen.value = false
    projectDraft.value = ''
    await router.push({
      name: 'tasks',
      params: { projectId: created.id },
    })
  }
  catch (cause) {
    showFailure(cause)
  }
  finally {
    creating.value = false
  }
}

async function startRename(project: ProjectDto): Promise<void> {
  editingProjectId.value = project.id
  renameDraft.value = project.name
  await nextTick()
  renameInput.value?.focus()
}

function cancelRename(): void {
  if (busyProjectId.value !== null) {
    return
  }
  editingProjectId.value = null
  renameDraft.value = ''
}

async function submitRename(project: ProjectDto): Promise<void> {
  const name = renameDraft.value.trim()
  if (name === '' && project.name !== '') {
    toast.show({
      tone: 'error',
      title: t('app.projects.operationFailed'),
      description: t('app.projects.errors.INVALID_PROJECT_INPUT'),
    })
    return
  }
  if (name === project.name || (name === '' && project.name === '')) {
    cancelRename()
    return
  }
  busyProjectId.value = project.id
  try {
    await rename(project.id, name)
    editingProjectId.value = null
    renameDraft.value = ''
  }
  catch (cause) {
    showFailure(cause)
  }
  finally {
    busyProjectId.value = null
  }
}

async function pinProject(project: ProjectDto): Promise<void> {
  if (busyProjectId.value !== null || projects.value[0]?.id === project.id) {
    return
  }
  busyProjectId.value = project.id
  try {
    await pin(project.id)
  }
  catch (cause) {
    showFailure(cause)
  }
  finally {
    busyProjectId.value = null
  }
}

function requestDelete(project: ProjectDto): void {
  deleteTarget.value = project
  deleteError.value = ''
  deleteOpen.value = true
}

async function confirmDelete(): Promise<void> {
  const project = deleteTarget.value
  if (!project || deleting.value) {
    return
  }
  deleting.value = true
  deleteError.value = ''
  try {
    await remove(project.id)
    deleteOpen.value = false
    deleteTarget.value = null
    editingProjectId.value = null
    toast.show({
      tone: 'success',
      title: t('app.projects.deleted'),
    })
  }
  catch (cause) {
    deleteError.value = failureMessage(cause)
    showFailure(cause)
  }
  finally {
    deleting.value = false
  }
}
</script>

<template>
  <aside class="flex w-58 shrink-0 flex-col border-r border-line bg-surface px-3 py-4">
    <div class="drag-region flex items-center gap-2.5 px-1.5 pb-5">
      <img :src="lampLogo" alt="" class="size-8 shrink-0 object-contain">
      <div class="leading-tight">
        <p class="text-[14px] font-semibold tracking-wide text-ink">
          {{ t('app.name') }}
        </p>
      </div>
    </div>

    <nav class="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
      <RouterLink
        :to="inspirationItem.to"
        :class="navClass"
        :active-class="navActiveClass"
      >
        <component :is="inspirationItem.icon" class="size-4 shrink-0" :stroke-width="1.8" />
        {{ t(inspirationItem.labelKey) }}
      </RouterLink>

      <div class="group relative">
        <RouterLink
          to="/tasks"
          class="pr-10"
          :class="navClass"
          :active-class="navActiveClass"
        >
          <ListTodo class="size-4 shrink-0" :stroke-width="1.8" />
          {{ t('app.nav.tasks') }}
        </RouterLink>
        <Tooltip :content="t('app.projects.add')" side="right">
          <button
            type="button"
            class="absolute top-1.5 right-1 grid size-7 cursor-pointer place-items-center rounded-md text-muted opacity-0 transition-colors hover:bg-fill-hover hover:text-ink focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100"
            :aria-label="t('app.projects.add')"
            @click="openComposer"
          >
            <Plus class="size-4" :stroke-width="1.8" />
          </button>
        </Tooltip>
      </div>

      <form v-if="composerOpen" class="px-1 py-1" @submit.prevent="submitProject">
        <div class="relative">
          <Input
            ref="projectInput"
            v-model="projectDraft"
            :maxlength="PROJECT_NAME_MAX_LENGTH"
            :readonly="creating"
            :placeholder="t('app.projects.namePlaceholder')"
            :aria-label="t('app.projects.namePlaceholder')"
            class="pr-16"
            @keydown.esc.stop="closeComposer"
          />
          <div class="absolute top-1 right-1 flex items-center">
            <button
              type="submit"
              class="grid size-7 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-fill-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
              :disabled="creating || projectDraft.trim() === ''"
              :aria-label="t('app.projects.create')"
            >
              <Loader2 v-if="creating" class="size-4 animate-spin" :stroke-width="1.8" />
              <Check v-else class="size-4" :stroke-width="1.8" />
            </button>
            <button
              type="button"
              class="grid size-7 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-fill-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
              :disabled="creating"
              :aria-label="t('app.common.cancel')"
              @click="closeComposer"
            >
              <X class="size-4" :stroke-width="1.8" />
            </button>
          </div>
        </div>
      </form>

      <template v-for="project in projects" :key="project.id">
        <form
          v-if="editingProjectId === project.id"
          class="relative mx-1 py-1"
          @submit.prevent="submitRename(project)"
        >
          <Input
            :ref="setRenameInput"
            v-model="renameDraft"
            :maxlength="PROJECT_NAME_MAX_LENGTH"
            :readonly="busyProjectId === project.id"
            :placeholder="t('app.projects.defaultName')"
            :aria-label="t('app.projects.rename')"
            class="pr-16 pl-10"
            @keydown.esc.stop="cancelRename"
          />
          <div class="absolute top-1 right-1 flex items-center">
            <button
              type="submit"
              class="grid size-7 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-fill-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
              :disabled="busyProjectId === project.id"
              :aria-label="t('app.projects.rename')"
            >
              <Loader2
                v-if="busyProjectId === project.id"
                class="size-4 animate-spin"
                :stroke-width="1.8"
              />
              <Check v-else class="size-4" :stroke-width="1.8" />
            </button>
            <button
              type="button"
              class="grid size-7 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-fill-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
              :disabled="busyProjectId === project.id"
              :aria-label="t('app.common.cancel')"
              @click="cancelRename"
            >
              <X class="size-4" :stroke-width="1.8" />
            </button>
          </div>
        </form>

        <ContextMenuRoot v-else>
          <ContextMenuTrigger as-child>
            <RouterLink
              :to="{ name: 'tasks', params: { projectId: project.id } }"
              :class="projectClass"
              :active-class="projectActiveClass"
            >
              <span class="min-w-0 truncate">{{ projectName(project) }}</span>
            </RouterLink>
          </ContextMenuTrigger>

          <ContextMenuPortal>
            <ContextMenuContent class="z-50 min-w-44 rounded-lg bg-surface p-1 shadow-overlay">
              <ContextMenuItem
                class="relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-[14px] text-ink-soft outline-none data-[highlighted]:bg-default data-[highlighted]:text-ink"
                @select="startRename(project)"
              >
                <Pencil class="size-4 shrink-0 text-muted" :stroke-width="1.8" />
                {{ t('app.projects.rename') }}
              </ContextMenuItem>
              <ContextMenuItem
                class="relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-[14px] text-ink-soft outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-default data-[highlighted]:text-ink"
                :disabled="projects[0]?.id === project.id || busyProjectId !== null"
                @select="pinProject(project)"
              >
                <ArrowUpToLine class="size-4 shrink-0 text-muted" :stroke-width="1.8" />
                {{ t('app.projects.pin') }}
              </ContextMenuItem>
              <ContextMenuSeparator class="mx-1 my-1 h-px bg-line" />
              <ContextMenuItem
                class="relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-[14px] text-danger outline-none data-[highlighted]:bg-danger-soft data-[highlighted]:text-danger-soft-foreground"
                @select="requestDelete(project)"
              >
                <Trash2 class="size-4 shrink-0" :stroke-width="1.8" />
                {{ t('app.projects.delete') }}
              </ContextMenuItem>
            </ContextMenuContent>
          </ContextMenuPortal>
        </ContextMenuRoot>
      </template>

      <div v-if="projectsLoading && projects.length === 0" class="px-2.5 py-1.5 text-[13px] text-muted">
        {{ t('app.common.loading') }}
      </div>
      <div v-else-if="projectsError && projects.length === 0" class="px-2.5 py-1.5">
        <button
          type="button"
          class="text-left text-[13px] text-danger transition-colors hover:underline"
          @click="loadProjects"
        >
          {{ t('app.projects.loadError') }} · {{ t('app.projects.retry') }}
        </button>
      </div>

      <RouterLink
        :to="calendarItem.to"
        class="mt-1"
        :class="navClass"
        :active-class="navActiveClass"
      >
        <component :is="calendarItem.icon" class="size-4 shrink-0" :stroke-width="1.8" />
        {{ t(calendarItem.labelKey) }}
      </RouterLink>
    </nav>

    <div class="mt-3 flex flex-col gap-0.5">
      <RouterLink
        :to="statsItem.to"
        :class="navClass"
        :active-class="navActiveClass"
      >
        <component :is="statsItem.icon" class="size-4 shrink-0" :stroke-width="1.8" />
        {{ t(statsItem.labelKey) }}
      </RouterLink>
      <RouterLink
        :to="settingsItem.to"
        :class="navClass"
        :active-class="navActiveClass"
      >
        <component :is="settingsItem.icon" class="size-4 shrink-0" :stroke-width="1.8" />
        {{ t(settingsItem.labelKey) }}
      </RouterLink>
    </div>
  </aside>

  <ConfirmDialog
    v-model:open="deleteOpen"
    :title="t('app.projects.confirmDelete.title')"
    :message="t('app.projects.confirmDelete.message', {
      name: deleteTarget ? projectName(deleteTarget) : '',
    })"
    :confirm-text="t('app.projects.confirmDelete.confirm')"
    :loading="deleting"
    :error="deleteError"
    @confirm="confirmDelete"
  />
</template>
