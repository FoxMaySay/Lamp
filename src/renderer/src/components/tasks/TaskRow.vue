<script setup lang="ts">
/**
 * One task row: status menu, title, priority menu, due-date chip and delete action.
 *
 * The whole row opens the detail panel; the interactive controls stop the click from bubbling so a
 * status, priority or due-date change never also selects the task.
 */

import type { TaskDto, TaskUpdateInput } from '@shared/types'
import TaskDueDatePicker from '@renderer/components/tasks/TaskDueDatePicker.vue'
import IconButton from '@renderer/components/ui/IconButton.vue'
import {
  dueDateToneClass,
  formatDueDateLabel,
  TASK_PRIORITY_KEYS,
  TASK_PRIORITY_MENU_ORDER,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
} from '@renderer/lib/tasks'
import { TASK_STATUSES } from '@shared/types'
import { taskDueState } from '@shared/utils/task'
import { Calendar, Trash2 } from 'lucide-vue-next'
import {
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
const dueState = computed(() => taskDueState(props.task.dueDate, props.todayKey))
const dueLabel = computed(() => props.task.dueDate === null
  ? ''
  : formatDueDateLabel(props.task.dueDate, props.todayKey, locale.value, {
      today: t('app.tasks.due.today'),
      tomorrow: t('app.tasks.due.tomorrow'),
    }))
// One trigger element for both states: Reka keeps the removed element as its anchor when an
// as-child trigger is swapped, which would reopen the popover in a viewport corner.
const dueTriggerClass = computed(() => props.task.dueDate === null
  ? 'grid size-6 place-items-center text-muted opacity-0 transition-opacity hover:bg-fill-hover focus-visible:opacity-100 group-hover:opacity-100'
  : `flex h-6 items-center gap-1 px-1.5 transition-colors ${dueDateToneClass(dueState.value)}`)
const dueTriggerLabel = computed(() => props.task.dueDate === null
  ? t('app.tasks.due.set')
  : t('app.tasks.due.chipAria', { date: dueLabel.value }))

function selectDue(value: string | null): void {
  emit('update', { dueDate: value })
}
</script>

<template>
  <li
    class="group flex h-9 cursor-pointer items-center gap-2 rounded-lg px-2 transition-colors hover:bg-fill"
    @click="emit('select')"
  >
    <DropdownMenuRoot>
      <DropdownMenuTrigger as-child>
        <button
          type="button"
          class="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md transition-colors hover:bg-fill-hover"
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
            class="relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-ink-soft outline-none data-[highlighted]:bg-default data-[highlighted]:text-ink"
            @select="emit('update', { status })"
          >
            <component
              :is="TASK_STATUS_META[status].icon"
              class="size-3.5 shrink-0"
              :class="TASK_STATUS_META[status].className"
              :stroke-width="1.8"
            />
            {{ t(`app.tasks.status.${status}`) }}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>

    <button
      type="button"
      class="min-w-0 flex-1 cursor-pointer truncate text-left text-[13px] text-ink"
      @click.stop="emit('select')"
    >
      {{ props.task.title }}
    </button>

    <DropdownMenuRoot>
      <DropdownMenuTrigger as-child>
        <button
          type="button"
          class="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md transition-colors hover:bg-fill-hover"
          :class="props.task.priority === 0 && 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'"
          :aria-label="t('app.tasks.priorityMenuAria')"
          @click.stop
        >
          <component
            :is="priorityMeta.icon"
            class="size-3.5"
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
            class="relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-ink-soft outline-none data-[highlighted]:bg-default data-[highlighted]:text-ink"
            @select="emit('update', { priority })"
          >
            <component
              :is="TASK_PRIORITY_META[priority].icon"
              class="size-3.5 shrink-0"
              :class="TASK_PRIORITY_META[priority].className"
              :stroke-width="1.8"
            />
            {{ t(`app.tasks.priority.${TASK_PRIORITY_KEYS[priority]}`) }}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>

    <TaskDueDatePicker
      :due-date="props.task.dueDate"
      :today-key="props.todayKey"
      @select="selectDue"
    >
      <button
        type="button"
        class="shrink-0 cursor-pointer rounded-md text-[11.5px]"
        :class="dueTriggerClass"
        :aria-label="dueTriggerLabel"
        @click.stop
      >
        <Calendar
          :class="props.task.dueDate === null ? 'size-3.5' : 'size-3'"
          :stroke-width="1.8"
        />
        <span v-if="props.task.dueDate !== null">{{ dueLabel }}</span>
      </button>
    </TaskDueDatePicker>

    <span class="shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100" @click.stop>
      <IconButton
        :label="t('app.tasks.detail.delete')"
        class="size-7"
        @click="emit('remove')"
      >
        <Trash2 class="size-3.5" :stroke-width="1.8" />
      </IconButton>
    </span>
  </li>
</template>
