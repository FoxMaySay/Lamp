<script setup lang="ts">
/**
 * Displays a task on the selected calendar day and opens its read-only details.
 */

import type { TaskDto } from '@shared/types'
import {
  TASK_PRIORITY_KEYS,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
} from '@renderer/lib/tasks'
import { isTaskStatusTerminal } from '@shared/types'
import { Star } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{ task: TaskDto }>()

const emit = defineEmits<{
  select: []
}>()

const { t } = useI18n()

const statusMeta = computed(() => TASK_STATUS_META[props.task.status])
const priorityMeta = computed(() => TASK_PRIORITY_META[props.task.priority])
const terminal = computed(() => isTaskStatusTerminal(props.task.status))
const priorityLabel = computed(() =>
  t(`app.tasks.priority.${TASK_PRIORITY_KEYS[props.task.priority]}`))
</script>

<template>
  <li>
    <button
      type="button"
      class="flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-left text-[14px] leading-5 transition-colors hover:bg-surface-2"
      @click="emit('select')"
    >
      <span
        class="grid size-7 shrink-0 place-items-center"
        role="img"
        :aria-label="t(`app.tasks.status.${props.task.status}`)"
      >
        <component
          :is="statusMeta.icon"
          class="size-4"
          :class="statusMeta.className"
          :stroke-width="1.8"
          aria-hidden="true"
        />
      </span>
      <span class="min-w-0 flex-1 truncate" :class="terminal ? 'text-muted line-through' : 'text-ink'">
        {{ props.task.title }}
      </span>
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
    </button>
  </li>
</template>
