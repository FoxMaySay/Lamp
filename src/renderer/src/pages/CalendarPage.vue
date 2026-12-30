<script setup lang="ts">
/**
 * Calendar page: month-first task calendar with per-day due tasks, paging, a selected-day agenda,
 * inline quick add, status filtering and the shared task detail dialog.
 *
 * Every mutation persists through useTasks and updates the shared task list; a failure reloads the
 * list so the grid never keeps an optimistic value the store rejected. Tasks are grouped by local
 * due-date keys; open recurring tasks are expanded across matching current/future grid cells, while
 * canceled recurring tasks and standalone completed occurrence records only appear on their due
 * date, so a task without a due date never appears on the calendar. Sidebar project deletions
 * trigger a task reload via `projectsRevision`.
 * Future non-current occurrences of a recurring series cannot be toggled complete because advancing
 * the cursor past them would drop the pending current occurrence. Weekday labels count from Monday
 * 2024-01-01, matching the Monday-first grid.
 */

import type { CalendarDay } from '@renderer/lib/calendar'
import type { TaskDto, TaskUpdateInput } from '@shared/types'
import CalendarTaskItem from '@renderer/components/calendar/CalendarTaskItem.vue'
import PageHeader from '@renderer/components/layout/PageHeader.vue'
import TaskDetailPanel from '@renderer/components/tasks/TaskDetailPanel.vue'
import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import ConfirmDialog from '@renderer/components/ui/ConfirmDialog.vue'
import EmptyState from '@renderer/components/ui/EmptyState.vue'
import IconButton from '@renderer/components/ui/IconButton.vue'
import Input from '@renderer/components/ui/Input.vue'
import SegmentedControl from '@renderer/components/ui/SegmentedControl.vue'
import { useProjects } from '@renderer/composables/useProjects'
import { useTasks } from '@renderer/composables/useTasks'
import { useToast } from '@renderer/composables/useToast'
import {
  buildMonthGrid,
  DAYS_IN_WEEK,
  moveDateToMonth,
  shiftMonthKey,
  toMonthKey,
} from '@renderer/lib/calendar'
import { TASK_RECURRENCE_LABEL_KEYS, taskFailureMessage } from '@renderer/lib/tasks'
import { isTaskStatusTerminal, TASK_TITLE_MAX_LENGTH } from '@shared/types'
import { shiftDateKey, toLocalDateKey } from '@shared/utils/date'
import { isTaskOpen, taskOccursOnDate } from '@shared/utils/task'
import { useIntervalFn } from '@vueuse/core'
import { CalendarDays, ChevronLeft, ChevronRight, Plus, X } from 'lucide-vue-next'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

type CalendarFilter = 'all' | 'open' | 'done'

const CALENDAR_FILTERS: readonly CalendarFilter[] = ['all', 'open', 'done']
const CELL_TASK_LIMIT = 3
const DAY_MS = 86_400_000
const EMPTY_TASKS: TaskDto[] = []

const { t, locale } = useI18n()
const toast = useToast()
const { tasks, loading, error, load, create, update, remove } = useTasks()
const {
  projects,
  loading: projectsLoading,
  revision: projectsRevision,
  load: loadProjects,
} = useProjects()

const todayKey = ref(toLocalDateKey(new Date()))
useIntervalFn(() => {
  todayKey.value = toLocalDateKey(new Date())
}, 1000)

const cursorMonth = ref(toMonthKey(todayKey.value))
const selectedKey = ref(todayKey.value)

const composing = ref(false)
const composerDraft = ref('')
const creating = ref(false)
const composerInput = ref<InstanceType<typeof Input> | null>(null)
const dayPanel = ref<HTMLElement | null>(null)
const grid = ref<HTMLElement | null>(null)

const selectedId = ref<string | null>(null)
const selectedTask = computed<TaskDto | null>(() =>
  tasks.value.find(task => task.id === selectedId.value) ?? null)

const deleteTarget = ref<TaskDto | null>(null)
const deleteOpen = ref(false)
const deleteError = ref<{ cause: unknown } | null>(null)
const deleting = ref(false)

const filter = ref<CalendarFilter>('all')
const filterSelection = computed<string>({
  get: () => filter.value,
  set: (value) => {
    if (isCalendarFilter(value)) {
      filter.value = value
    }
  },
})
const filterOptions = computed(() => CALENDAR_FILTERS.map(value => ({
  value,
  label: t(`app.calendar.filters.${value}`),
})))

const weeks = computed(() => buildMonthGrid(cursorMonth.value))

const fullDateFormatter = computed(() => new Intl.DateTimeFormat(locale.value, {
  dateStyle: 'full',
  timeZone: 'UTC',
}))

const monthLabel = computed(() =>
  new Intl.DateTimeFormat(locale.value, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dateFromKey(`${cursorMonth.value}-01`)))

const selectedDateParts = computed(() => {
  const date = dateFromKey(selectedKey.value)
  return {
    day: String(date.getUTCDate()),
    weekday: new Intl.DateTimeFormat(locale.value, {
      weekday: 'long',
      timeZone: 'UTC',
    }).format(date),
    monthYear: new Intl.DateTimeFormat(locale.value, {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date),
  }
})

const weekdayLabels = computed(() => {
  const formatter = new Intl.DateTimeFormat(locale.value, {
    weekday: 'short',
    timeZone: 'UTC',
  })
  const monday = Date.UTC(2024, 0, 1)
  return Array.from(
    { length: DAYS_IN_WEEK },
    (_, index) => formatter.format(new Date(monday + index * DAY_MS)),
  )
})

const tasksByDate = computed(() => {
  const grouped = new Map<string, TaskDto[]>()
  const gridKeys = weeks.value.flat().map(day => day.key)
  const push = (key: string, task: TaskDto): void => {
    const list = grouped.get(key)
    if (list) {
      list.push(task)
    }
    else {
      grouped.set(key, [task])
    }
  }
  for (const task of tasks.value) {
    if (task.dueDate === null || !matchesFilter(task)) {
      continue
    }
    if (task.recurrence === 'none' || !isTaskOpen(task)) {
      push(task.dueDate, task)
      continue
    }
    for (const key of gridKeys) {
      if (key < todayKey.value && key !== task.dueDate) {
        continue
      }
      if (taskOccursOnDate(task, key)) {
        push(key, task)
      }
    }
  }
  return grouped
})

const selectedTasks = computed(() => dayTasks(selectedKey.value))

onMounted(() => {
  void loadProjects().then(() => load())
})

watch(error, (failure) => {
  if (failure) {
    showFailure(failure.cause, t('app.tasks.loadError'))
  }
})

watch(projectsRevision, () => {
  void load()
})

function isCalendarFilter(value: unknown): value is CalendarFilter {
  return typeof value === 'string' && (CALENDAR_FILTERS as readonly string[]).includes(value)
}

function dateFromKey(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`)
}

function matchesFilter(task: TaskDto): boolean {
  if (filter.value === 'open') {
    return isTaskOpen(task)
  }
  if (filter.value === 'done') {
    return task.status === 'done'
  }
  return true
}

function dayTasks(key: string): TaskDto[] {
  return tasksByDate.value.get(key) ?? EMPTY_TASKS
}

function dayMoreCount(key: string): number {
  return Math.max(0, dayTasks(key).length - CELL_TASK_LIMIT)
}

function failureMessage(cause: unknown): string {
  return taskFailureMessage(cause, t)
}

function showFailure(cause: unknown, title = t('app.tasks.opFailed')): void {
  toast.show({
    tone: 'error',
    title,
    description: failureMessage(cause),
  })
}

function setSelectedDate(key: string): void {
  if (key !== selectedKey.value) {
    selectedKey.value = key
    composing.value = false
    composerDraft.value = ''
  }
  cursorMonth.value = toMonthKey(key)
}

function selectCell(key: string): void {
  setSelectedDate(key)
  void focusDay(key)
}

function goToMonth(monthKey: string): void {
  const targetKey = toMonthKey(selectedKey.value) === monthKey
    ? selectedKey.value
    : moveDateToMonth(selectedKey.value, monthKey)
  setSelectedDate(targetKey)
}

function shiftCursor(delta: number): void {
  goToMonth(shiftMonthKey(cursorMonth.value, delta))
}

function shiftSelectedDay(delta: number): void {
  setSelectedDate(shiftDateKey(selectedKey.value, delta))
}

async function focusDay(key: string): Promise<void> {
  await nextTick()
  grid.value
    ?.querySelector<HTMLButtonElement>(`[data-date="${key}"]`)
    ?.focus()
}

function onDayKeydown(event: KeyboardEvent, day: CalendarDay): void {
  if (event.metaKey || event.ctrlKey || event.altKey) {
    return
  }
  let targetKey: string | null = null
  if (event.key === 'ArrowLeft') {
    targetKey = shiftDateKey(day.key, -1)
  }
  else if (event.key === 'ArrowRight') {
    targetKey = shiftDateKey(day.key, 1)
  }
  else if (event.key === 'ArrowUp') {
    targetKey = shiftDateKey(day.key, -DAYS_IN_WEEK)
  }
  else if (event.key === 'ArrowDown') {
    targetKey = shiftDateKey(day.key, DAYS_IN_WEEK)
  }
  else if (event.key === 'PageUp' || event.key === 'PageDown') {
    const delta = event.key === 'PageUp'
      ? -1
      : 1
    targetKey = moveDateToMonth(day.key, shiftMonthKey(toMonthKey(day.key), delta))
  }
  if (targetKey === null) {
    return
  }
  event.preventDefault()
  setSelectedDate(targetKey)
  void focusDay(targetKey)
}

function goToday(): void {
  todayKey.value = toLocalDateKey(new Date())
  setSelectedDate(todayKey.value)
}

function dayAria(day: CalendarDay): string {
  return t('app.calendar.dayAria', {
    date: fullDateFormatter.value.format(dateFromKey(day.key)),
    total: dayTasks(day.key).length,
  })
}

function dayButtonClass(day: CalendarDay): string {
  if (day.key === todayKey.value) {
    return 'bg-accent font-semibold text-accent-ink hover:bg-accent-hover'
  }
  if (day.key === selectedKey.value) {
    return 'bg-accent-soft font-semibold text-accent-soft-foreground hover:bg-accent-line'
  }
  if (!day.inMonth) {
    return 'font-medium text-muted hover:bg-fill hover:text-ink'
  }
  return 'font-medium text-ink-soft hover:bg-fill hover:text-ink'
}

function dayCellClass(day: CalendarDay, dayIndex: number, weekIndex: number): string[] {
  return [
    'border-line-subtle',
    dayIndex < DAYS_IN_WEEK - 1
      ? 'border-r'
      : '',
    weekIndex < weeks.value.length - 1
      ? 'border-b'
      : '',
    day.key === selectedKey.value
      ? 'relative z-10 bg-accent-faint ring-1 ring-inset ring-accent'
      : day.inMonth
        ? 'bg-surface hover:bg-default'
        : 'bg-canvas hover:bg-default',
  ]
}

function taskDotClass(task: TaskDto): string {
  if (task.status === 'done') {
    return 'bg-success'
  }
  if (task.status === 'in_progress') {
    return 'bg-warning'
  }
  if (task.status === 'todo' && task.priority === 4) {
    return 'bg-danger'
  }
  return 'bg-muted'
}

function taskChipClass(task: TaskDto): string {
  if (task.status === 'done') {
    return 'bg-success-soft text-success-soft-foreground'
  }
  if (task.status === 'in_progress') {
    return 'bg-warning-soft text-warning-soft-foreground'
  }
  if (task.status === 'canceled') {
    return 'bg-surface-2 text-muted hover:bg-surface-3 hover:text-ink'
  }
  return 'bg-surface-2 text-ink-soft hover:bg-surface-3 hover:text-ink'
}

function taskChipAria(task: TaskDto): string {
  if (task.recurrence !== 'none') {
    return t('app.calendar.taskChipAriaRecurring', {
      title: task.title,
      status: t(`app.tasks.status.${task.status}`),
      recurrence: t(TASK_RECURRENCE_LABEL_KEYS[task.recurrence]),
    })
  }
  return t('app.calendar.taskChipAria', {
    title: task.title,
    status: t(`app.tasks.status.${task.status}`),
  })
}

function moreTasksLabel(key: string): string {
  return t('app.calendar.moreTasks', {
    total: dayMoreCount(key),
  })
}

function openTask(task: TaskDto, dateKey: string): void {
  setSelectedDate(dateKey)
  selectedId.value = task.id
}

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

function toggleDisabled(task: TaskDto, dateKey: string): boolean {
  return task.recurrence !== 'none' && dateKey > todayKey.value && dateKey !== task.dueDate
}

function toggleComplete(task: TaskDto, dateKey: string): void {
  if (toggleDisabled(task, dateKey)) {
    return
  }
  if (task.status === 'done') {
    void applyUpdate(task, { status: 'todo' })
    return
  }
  void applyUpdate(task, task.recurrence === 'none'
    ? { status: 'done' }
    : { status: 'done', occurrenceDate: dateKey })
}

async function openComposer(): Promise<void> {
  composing.value = true
  await nextTick()
  const panel = dayPanel.value
  if (panel) {
    panel.scrollIntoView({ block: 'nearest' })
  }
  composerInput.value?.focus()
}

function closeComposer(): void {
  if (creating.value) {
    return
  }
  composing.value = false
  composerDraft.value = ''
}

async function addTask(): Promise<void> {
  const title = composerDraft.value.trim()
  if (title === '' || creating.value) {
    return
  }
  const projectId = projects.value[0]?.id
  if (!projectId) {
    showFailure(new Error('No active project'))
    return
  }
  const dueDate = selectedKey.value
  creating.value = true
  try {
    await create({ projectId, title, dueDate })
    if (filter.value === 'done') {
      filter.value = 'all'
    }
    if (selectedKey.value === dueDate) {
      composerDraft.value = ''
      await nextTick()
      composerInput.value?.focus()
    }
  }
  catch (cause) {
    showFailure(cause)
  }
  finally {
    creating.value = false
  }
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
</script>

<template>
  <div class="h-full min-h-0 overflow-hidden">
    <div class="mx-auto flex h-full w-full max-w-[1440px] flex-col gap-4 px-8 py-6">
      <PageHeader :title="t('app.pages.calendar')" />

      <div class="min-h-0 flex-1 overflow-y-auto pr-1">
        <div
          v-if="(loading || projectsLoading) && tasks.length === 0"
          class="text-[14px] text-muted"
        >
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

        <div
          v-else
          class="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_300px] xl:items-start"
        >
          <section class="overflow-hidden rounded-card border border-line bg-surface shadow-soft">
            <div class="flex flex-wrap items-center gap-x-2 gap-y-2 border-b border-line-subtle px-4 py-3">
              <div class="flex items-center gap-1">
                <IconButton
                  :label="t('app.tasks.due.prevMonth')"
                  class="size-8"
                  @click="shiftCursor(-1)"
                >
                  <ChevronLeft class="size-4 shrink-0" :stroke-width="1.8" aria-hidden="true" />
                </IconButton>
                <h2
                  class="w-36 truncate px-2 text-center text-[16px] font-semibold leading-6 text-ink"
                  aria-live="polite"
                >
                  {{ monthLabel }}
                </h2>
                <IconButton
                  :label="t('app.tasks.due.nextMonth')"
                  class="size-8"
                  @click="shiftCursor(1)"
                >
                  <ChevronRight class="size-4 shrink-0" :stroke-width="1.8" aria-hidden="true" />
                </IconButton>
              </div>
              <Button variant="secondary" size="sm" @click="goToday">
                <CalendarDays class="size-4 shrink-0" :stroke-width="1.8" aria-hidden="true" />
                {{ t('app.calendar.today') }}
              </Button>
              <SegmentedControl
                v-model="filterSelection"
                :options="filterOptions"
                size="sm"
                class="ml-auto"
                :aria-label="t('app.calendar.filterAria')"
              />
            </div>

            <div ref="grid" role="grid" :aria-label="monthLabel">
              <div class="grid grid-cols-7 border-b border-line-subtle" role="row">
                <div
                  v-for="(label, index) in weekdayLabels"
                  :key="index"
                  role="columnheader"
                  class="flex h-9 items-center justify-center text-[12.5px] font-medium text-muted"
                >
                  {{ label }}
                </div>
              </div>

              <div
                v-for="(week, weekIndex) in weeks"
                :key="week[0]?.key ?? weekIndex"
                class="grid grid-cols-7"
                role="row"
              >
                <div
                  v-for="(day, dayIndex) in week"
                  :key="day.key"
                  role="gridcell"
                  :aria-selected="day.key === selectedKey"
                  class="flex min-h-[96px] min-w-0 cursor-pointer flex-col p-1.5 transition-colors"
                  :class="dayCellClass(day, dayIndex, weekIndex)"
                  @click="selectCell(day.key)"
                >
                  <div class="flex h-6 items-center justify-between gap-1">
                    <button
                      type="button"
                      :data-date="day.key"
                      :tabindex="day.key === selectedKey ? 0 : -1"
                      class="grid size-6 shrink-0 cursor-pointer place-items-center rounded-full text-[13px] transition-colors"
                      :class="dayButtonClass(day)"
                      :aria-label="dayAria(day)"
                      :aria-current="day.key === todayKey ? 'date' : undefined"
                      @click.stop="setSelectedDate(day.key)"
                      @keydown="onDayKeydown($event, day)"
                    >
                      {{ day.day }}
                    </button>
                    <span
                      v-if="day.key === todayKey"
                      class="truncate pr-1 text-[11px] font-medium leading-4 text-accent-soft-foreground"
                    >
                      {{ t('app.calendar.today') }}
                    </span>
                  </div>

                  <div class="mt-1.5 flex min-w-0 flex-col gap-1">
                    <button
                      v-for="task in dayTasks(day.key).slice(0, CELL_TASK_LIMIT)"
                      :key="task.id"
                      type="button"
                      tabindex="-1"
                      class="flex h-6 w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-2 text-left text-[12.5px] leading-[18px] transition-colors"
                      :class="taskChipClass(task)"
                      :title="task.title"
                      :aria-label="taskChipAria(task)"
                      @click.stop="openTask(task, day.key)"
                    >
                      <span
                        class="size-1.5 shrink-0 rounded-full"
                        :class="taskDotClass(task)"
                        aria-hidden="true"
                      />
                      <span
                        class="min-w-0 flex-1 truncate"
                        :class="isTaskStatusTerminal(task.status) ? 'line-through' : undefined"
                      >
                        {{ task.title }}
                      </span>
                    </button>
                    <button
                      v-if="dayMoreCount(day.key) > 0"
                      type="button"
                      tabindex="-1"
                      class="flex h-6 w-full cursor-pointer items-center rounded-md px-2 text-left text-[12px] font-medium leading-[18px] text-muted transition-colors hover:bg-fill hover:text-ink"
                      :aria-label="moreTasksLabel(day.key)"
                      @click.stop="setSelectedDate(day.key)"
                    >
                      {{ moreTasksLabel(day.key) }}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <aside
            ref="dayPanel"
            class="flex flex-col overflow-hidden rounded-card border border-line bg-surface shadow-soft xl:sticky xl:top-0"
            :aria-label="t('app.calendar.dayPanelAria')"
          >
            <header
              class="flex items-start justify-between gap-3 border-b border-line-subtle bg-accent-faint px-4 py-4"
            >
              <div class="min-w-0">
                <p class="text-[13px] font-medium leading-[18px] text-accent-soft-foreground">
                  {{ selectedDateParts.weekday }}
                </p>
                <div class="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span class="text-[22px] font-semibold leading-tight tabular-nums text-ink">
                    {{ selectedDateParts.day }}
                  </span>
                  <span class="text-[13px] font-medium text-ink-soft">
                    {{ selectedDateParts.monthYear }}
                  </span>
                  <span
                    v-if="selectedKey === todayKey"
                    class="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium leading-4 text-accent-ink"
                  >
                    {{ t('app.calendar.today') }}
                  </span>
                </div>
              </div>
              <div class="flex shrink-0 items-center">
                <IconButton
                  :label="t('app.calendar.prevDay')"
                  class="size-7"
                  @click="shiftSelectedDay(-1)"
                >
                  <ChevronLeft class="size-4 shrink-0" :stroke-width="1.8" aria-hidden="true" />
                </IconButton>
                <IconButton
                  :label="t('app.calendar.nextDay')"
                  class="size-7"
                  @click="shiftSelectedDay(1)"
                >
                  <ChevronRight class="size-4 shrink-0" :stroke-width="1.8" aria-hidden="true" />
                </IconButton>
              </div>
            </header>

            <div class="border-b border-line-subtle px-4 py-3">
              <form
                v-if="composing"
                class="flex items-center gap-2"
                @submit.prevent="addTask"
              >
                <Input
                  ref="composerInput"
                  v-model="composerDraft"
                  :maxlength="TASK_TITLE_MAX_LENGTH"
                  :readonly="creating"
                  :placeholder="t('app.calendar.composerPlaceholder')"
                  :aria-label="t('app.calendar.composerPlaceholder')"
                  class="min-w-0 flex-1"
                  @keydown.esc.stop="closeComposer"
                />
                <Button
                  type="submit"
                  variant="primary"
                  :disabled="creating || composerDraft.trim() === '' || projects.length === 0"
                >
                  {{ t('app.calendar.composerSubmit') }}
                </Button>
                <IconButton
                  :label="t('app.common.cancel')"
                  :disabled="creating"
                  @click="closeComposer"
                >
                  <X class="size-4 shrink-0" :stroke-width="1.8" aria-hidden="true" />
                </IconButton>
              </form>
              <Button
                v-else
                variant="secondary"
                class="w-full justify-start text-muted"
                @click="openComposer"
              >
                <Plus class="size-4 shrink-0" :stroke-width="1.8" aria-hidden="true" />
                {{ t('app.calendar.addTask') }}
              </Button>
            </div>

            <div class="px-3 py-3">
              <ul v-if="selectedTasks.length > 0" class="flex flex-col gap-1">
                <CalendarTaskItem
                  v-for="task in selectedTasks"
                  :key="task.id"
                  :task="task"
                  :toggle-disabled="toggleDisabled(task, selectedKey)"
                  @select="openTask(task, selectedKey)"
                  @toggle="toggleComplete(task, selectedKey)"
                />
              </ul>
              <EmptyState
                v-else
                :title="filter === 'all' ? t('app.calendar.dayEmptyTitle') : t('app.tasks.filterEmpty')"
                :description="filter === 'all'
                  ? t('app.calendar.dayEmptyDescription')
                  : t('app.calendar.dayFilterEmptyDescription')"
              >
                <template #icon>
                  <CalendarDays class="size-[18px]" :stroke-width="1.8" aria-hidden="true" />
                </template>
              </EmptyState>
            </div>
          </aside>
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
