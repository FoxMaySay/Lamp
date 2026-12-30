<script setup lang="ts">
/**
 * One task row: star toggle, status and priority menus, title, due-date chip and row context menu.
 *
 * The whole row opens the detail panel; interactive controls stop propagation so changes never
 * also select the task. Starred rows use the shared accent surface to highlight the full row.
 */

import type { TaskDto, TaskUpdateInput } from '@shared/types'
import TaskDueDatePicker from '@renderer/components/tasks/TaskDueDatePicker.vue'
import Tooltip from '@renderer/components/ui/Tooltip.vue'
import {
  dueDateToneClass,
  formatDueDateLabel,
  TASK_PRIORITY_KEYS,
  TASK_PRIORITY_MENU_ORDER,
  TASK_PRIORITY_META,
  TASK_RECURRENCE_LABEL_KEYS,
  TASK_STATUS_META,
} from '@renderer/lib/tasks'
import { TASK_STATUSES } from '@shared/types'
import { shiftDateKey } from '@shared/utils/date'
import { taskDisplayDueDate, taskDueState } from '@shared/utils/task'
import {
  Calendar,
  CalendarClock,
  CalendarDays,
  CircleCheck,
  Star,
  Trash2,
} from 'lucide-vue-next'
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuRoot,
  ContextMenuSeparator,
  ContextMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  task: TaskDto
  todayKey: string
}>()

const emit = defineEmits<{
  select: []
  update: [input: TaskUpdateInput]
  remove: []
}>()

const { t, locale } = useI18n()

const statusMeta = computed(() => TASK_STATUS_META[props.task.status])
const priorityMeta = computed(() => TASK_PRIORITY_META[props.task.priority])
const displayDueDate = computed(() => taskDisplayDueDate(props.task, props.todayKey))
const dueState = computed(() => taskDueState(displayDueDate.value, props.todayKey))
const recurrent = computed(() => props.task.recurrence !== 'none')
const recurrenceLabel = computed(() =>
  t(TASK_RECURRENCE_LABEL_KEYS[props.task.recurrence]))
const dueDateLabel = computed(() => displayDueDate.value === null
  ? ''
  : formatDueDateLabel(displayDueDate.value, props.todayKey, locale.value, {
      today: t('app.tasks.due.today'),
      tomorrow: t('app.tasks.due.tomorrow'),
    }))
const dueLabel = computed(() => {
  if (displayDueDate.value === null) {
    return ''
  }
  if (!recurrent.value) {
    return dueDateLabel.value
  }
  return t('app.tasks.recurrence.withDate', {
    recurrence: recurrenceLabel.value,
    date: dueDateLabel.value,
  })
})
const tomorrowKey = computed(() => shiftDateKey(props.todayKey, 1))
const starActionLabel = computed(() => props.task.starred
  ? t('app.tasks.star.remove')
  : t('app.tasks.star.add'))
const rowClass = computed(() => props.task.starred
  ? 'bg-accent-soft ring-1 ring-inset ring-accent-line hover:bg-accent-line'
  : 'hover:bg-fill')
const starButtonClass = computed(() => props.task.starred
  ? 'text-accent-soft-foreground'
  : 'text-muted opacity-0 group-hover:opacity-100 focus-visible:opacity-100')

// One trigger element for both states: Reka keeps the removed element as its anchor when an
// as-child trigger is swapped, which would reopen the popover in a viewport corner.
const dueTriggerClass = computed(() => props.task.dueDate === null
  ? 'grid size-7 place-items-center text-muted opacity-0 transition-opacity hover:bg-fill-hover focus-visible:opacity-100 group-hover:opacity-100'
  : `flex h-7 items-center gap-1 px-1.5 transition-colors ${dueDateToneClass(dueState.value)}`)
const dueTriggerLabel = computed(() => {
  if (props.task.dueDate === null) {
    return t('app.tasks.due.set')
  }
  if (recurrent.value) {
    return t('app.tasks.due.chipAriaRecurring', {
      date: dueDateLabel.value,
      recurrence: recurrenceLabel.value,
    })
  }
  return t('app.tasks.due.chipAria', { date: dueDateLabel.value })
})

function toggleStar(): void {
  emit('update', { starred: !props.task.starred })
}

function markComplete(): void {
  if (props.task.status !== 'done') {
    emit('update', { status: 'done' })
  }
}

function setDue(value: string | null): void {
  if (value !== props.task.dueDate) {
    emit('update', { dueDate: value })
  }
}
</script>

<template>
  <ContextMenuRoot>
    <ContextMenuTrigger as-child>
      <li
        class="group flex h-10 cursor-pointer items-center gap-2 rounded-lg px-2 transition-colors"
        :class="rowClass"
        @click="emit('select')"
      >
        <DropdownMenuRoot>
          <DropdownMenuTrigger as-child>
            <button
              type="button"
              class="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md transition-colors hover:bg-fill-hover"
              :aria-label="t('app.tasks.statusAria')"
              @click.stop
            >
              <component
                :is="statusMeta.icon"
                class="size-4"
                :class="statusMeta.className"
                :stroke-width="1.8"
              />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuPortal>
            <DropdownMenuContent
              align="start"
              :side-offset="6"
              class="z-50 min-w-44 rounded-lg bg-surface p-1 shadow-overlay"
            >
              <DropdownMenuItem
                v-for="status in TASK_STATUSES"
                :key="status"
                class="relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-[14px] text-ink-soft outline-none data-[highlighted]:bg-default data-[highlighted]:text-ink"
                @select="emit('update', { status })"
              >
                <component
                  :is="TASK_STATUS_META[status].icon"
                  class="size-4 shrink-0"
                  :class="TASK_STATUS_META[status].className"
                  :stroke-width="1.8"
                />
                {{ t(`app.tasks.status.${status}`) }}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </DropdownMenuRoot>

        <DropdownMenuRoot>
          <DropdownMenuTrigger as-child>
            <button
              type="button"
              class="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md transition-colors hover:bg-fill-hover"
              :aria-label="t('app.tasks.priorityMenuAria')"
              @click.stop
            >
              <component
                :is="priorityMeta.icon"
                class="size-4"
                :class="priorityMeta.className"
                :stroke-width="1.8"
              />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuPortal>
            <DropdownMenuContent
              align="end"
              :side-offset="6"
              class="z-50 min-w-40 rounded-lg bg-surface p-1 shadow-overlay"
            >
              <DropdownMenuItem
                v-for="priority in TASK_PRIORITY_MENU_ORDER"
                :key="priority"
                class="relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-[14px] text-ink-soft outline-none data-[highlighted]:bg-default data-[highlighted]:text-ink"
                @select="emit('update', { priority })"
              >
                <component
                  :is="TASK_PRIORITY_META[priority].icon"
                  class="size-4 shrink-0"
                  :class="TASK_PRIORITY_META[priority].className"
                  :stroke-width="1.8"
                />
                {{ t(`app.tasks.priority.${TASK_PRIORITY_KEYS[priority]}`) }}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </DropdownMenuRoot>

        <button
          type="button"
          class="min-w-0 flex-1 cursor-pointer truncate text-left text-[14px] text-ink"
          @click.stop="emit('select')"
        >
          {{ props.task.title }}
        </button>

        <Tooltip :content="starActionLabel">
          <button
            type="button"
            class="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md transition-colors hover:bg-fill-hover focus-visible:opacity-100"
            :class="starButtonClass"
            :aria-label="starActionLabel"
            :aria-pressed="props.task.starred"
            @click.stop="toggleStar"
          >
            <Star
              class="size-4"
              :class="props.task.starred ? 'fill-accent' : undefined"
              :stroke-width="1.8"
            />
          </button>
        </Tooltip>

        <TaskDueDatePicker
          :due-date="props.task.dueDate"
          :recurrence="props.task.recurrence"
          :today-key="props.todayKey"
          @change="emit('update', $event)"
        >
          <button
            type="button"
            class="shrink-0 cursor-pointer rounded-md text-[12.5px]"
            :class="dueTriggerClass"
            :aria-label="dueTriggerLabel"
            @click.stop
          >
            <Calendar
              class="size-4"
              :stroke-width="1.8"
              aria-hidden="true"
            />
            <span v-if="props.task.dueDate !== null">{{ dueLabel }}</span>
          </button>
        </TaskDueDatePicker>
      </li>
    </ContextMenuTrigger>

    <ContextMenuPortal>
      <ContextMenuContent class="z-50 min-w-44 rounded-lg bg-surface p-1 shadow-overlay">
        <ContextMenuItem
          class="relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-[14px] text-ink-soft outline-none data-[highlighted]:bg-default data-[highlighted]:text-ink"
          @select="toggleStar"
        >
          <Star
            class="size-4 shrink-0"
            :class="props.task.starred ? 'fill-accent text-accent-soft-foreground' : 'text-muted'"
            :stroke-width="1.8"
          />
          {{ starActionLabel }}
        </ContextMenuItem>
        <ContextMenuItem
          class="relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-[14px] text-ink-soft outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-default data-[highlighted]:text-ink"
          :disabled="props.task.status === 'done'"
          @select="markComplete"
        >
          <CircleCheck class="size-4 shrink-0 text-success" :stroke-width="1.8" />
          {{ t('app.tasks.contextMenu.markComplete') }}
        </ContextMenuItem>
        <ContextMenuItem
          class="relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-[14px] text-ink-soft outline-none data-[highlighted]:bg-default data-[highlighted]:text-ink"
          @select="setDue(props.todayKey)"
        >
          <CalendarDays class="size-4 shrink-0 text-warning" :stroke-width="1.8" />
          {{ t('app.tasks.contextMenu.dueToday') }}
        </ContextMenuItem>
        <ContextMenuItem
          class="relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-[14px] text-ink-soft outline-none data-[highlighted]:bg-default data-[highlighted]:text-ink"
          @select="setDue(tomorrowKey)"
        >
          <CalendarClock class="size-4 shrink-0 text-muted" :stroke-width="1.8" />
          {{ t('app.tasks.contextMenu.dueTomorrow') }}
        </ContextMenuItem>
        <ContextMenuSeparator class="mx-1 my-1 h-px bg-line" />
        <ContextMenuItem
          class="relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-[14px] text-danger outline-none data-[highlighted]:bg-danger-soft data-[highlighted]:text-danger-soft-foreground"
          @select="emit('remove')"
        >
          <Trash2 class="size-4 shrink-0" :stroke-width="1.8" />
          {{ t('app.tasks.contextMenu.delete') }}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenuPortal>
  </ContextMenuRoot>
</template>
