<script setup lang="ts">
/**
 * Compact checklist row for tasks due on the selected calendar day.
 *
 * The leading status control toggles between done and todo; full status, priority, due date and
 * deletion stay in the shared task detail dialog opened by selecting the row.
 */

import type { TaskDto } from '@shared/types'
import Tooltip from '@renderer/components/ui/Tooltip.vue'
import {
  TASK_PRIORITY_KEYS,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
} from '@renderer/lib/tasks'
import { isTaskStatusTerminal } from '@shared/types'
import { Star } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = withDefaults(
  defineProps<{
    task: TaskDto
    toggleDisabled?: boolean
  }>(),
  { toggleDisabled: false },
)

const emit = defineEmits<{
  select: []
  toggle: []
}>()

const { t } = useI18n()

const statusMeta = computed(() => TASK_STATUS_META[props.task.status])
const priorityMeta = computed(() => TASK_PRIORITY_META[props.task.priority])
const done = computed(() => props.task.status === 'done')
const terminal = computed(() => isTaskStatusTerminal(props.task.status))
const toggleLabel = computed(() => done.value
  ? t('app.calendar.reopenTask')
  : t('app.calendar.completeTask'))
const priorityLabel = computed(() =>
  t(`app.tasks.priority.${TASK_PRIORITY_KEYS[props.task.priority]}`))
</script>

<template>
  <li
    class="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-2 py-1 transition-colors hover:bg-surface-2"
    @click="emit('select')"
  >
    <Tooltip :content="toggleLabel">
      <button
        type="button"
        class="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md transition-colors enabled:hover:bg-fill-hover disabled:cursor-not-allowed disabled:opacity-50"
        :aria-label="toggleLabel"
        :aria-pressed="done"
        :disabled="props.toggleDisabled"
        @click.stop="emit('toggle')"
      >
        <component
          :is="statusMeta.icon"
          class="size-4"
          :class="statusMeta.className"
          :stroke-width="1.8"
          aria-hidden="true"
        />
      </button>
    </Tooltip>

    <button
      type="button"
      class="min-w-0 flex-1 cursor-pointer truncate text-left text-[14px] leading-5 transition-colors"
      :class="terminal ? 'text-muted line-through' : 'text-ink'"
      @click.stop="emit('select')"
    >
      {{ props.task.title }}
    </button>

    <span
      v-if="props.task.priority > 0"
      class="grid size-4 shrink-0 place-items-center"
      role="img"
      :aria-label="priorityLabel"
    >
      <component
        :is="priorityMeta.icon"
        class="size-4"
        :class="priorityMeta.className"
        :stroke-width="1.8"
        aria-hidden="true"
      />
    </span>

    <span
      v-if="props.task.starred"
      class="grid size-4 shrink-0 place-items-center"
      role="img"
      :aria-label="t('app.calendar.starred')"
    >
      <Star
        class="size-4 fill-accent text-accent-soft-foreground"
        :stroke-width="1.8"
        aria-hidden="true"
      />
    </span>
  </li>
</template>
