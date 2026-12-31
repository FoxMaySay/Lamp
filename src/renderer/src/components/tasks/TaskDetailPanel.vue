<script setup lang="ts">
/**
 * Task detail dialog with editable and read-only views of task content and properties.
 *
 * Title and description save on blur or the save shortcut, never per keystroke, because every task
 * mutation rewrites the whole local graph. The preview reads the persisted description.
 */

import type { TaskDto, TaskUpdateInput } from '@shared/types'
import MarkdownContent from '@renderer/components/markdown/MarkdownContent.vue'
import TaskDueDatePicker from '@renderer/components/tasks/TaskDueDatePicker.vue'
import Button from '@renderer/components/ui/Button.vue'
import Input from '@renderer/components/ui/Input.vue'
import Modal from '@renderer/components/ui/Modal.vue'
import Select from '@renderer/components/ui/Select.vue'
import Textarea from '@renderer/components/ui/Textarea.vue'
import {
  buildTaskDueText,
  TASK_PRIORITY_KEYS,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
} from '@renderer/lib/tasks'
import {
  isTaskPriority,
  isTaskStatus,
  TASK_DESCRIPTION_MAX_LENGTH,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_TITLE_MAX_LENGTH,
} from '@shared/types'
import { Calendar, ChevronDown, Trash2 } from 'lucide-vue-next'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  task: TaskDto
  todayKey: string
  readonly?: boolean
}>()

const emit = defineEmits<{
  close: []
  update: [input: TaskUpdateInput]
  remove: []
}>()

const { t, locale } = useI18n()

const descriptionLayout = 'min-h-80 px-4 py-3 text-[14px] leading-6'

const titleDraft = ref(props.task.title)
const titleFocused = ref(false)
const descriptionDraft = ref(props.task.description)
const editingDescription = ref(false)
const descriptionInput = ref<InstanceType<typeof Textarea> | null>(null)

watch(
  () => props.task,
  (task) => {
    if (!titleFocused.value) {
      titleDraft.value = task.title
    }
  },
)

const statusOptions = computed(() => TASK_STATUSES.map(value => ({
  value,
  label: t(`app.tasks.status.${value}`),
  icon: TASK_STATUS_META[value].icon,
  iconClass: TASK_STATUS_META[value].className,
})))

const priorityOptions = computed(() => TASK_PRIORITIES.map(value => ({
  value: String(value),
  label: t(`app.tasks.priority.${TASK_PRIORITY_KEYS[value]}`),
  icon: TASK_PRIORITY_META[value].icon,
  iconClass: TASK_PRIORITY_META[value].className,
})))

const dueText = computed(() => buildTaskDueText(props.task, props.todayKey, locale.value, t))
const dueLabel = computed(() => dueText.value.label || t('app.tasks.due.set'))
const dueTriggerLabel = computed(() => dueText.value.ariaLabel)
const readonlyProperties = computed(() => [
  {
    label: t('app.tasks.detail.statusLabel'),
    value: t(`app.tasks.status.${props.task.status}`),
    ...TASK_STATUS_META[props.task.status],
  },
  {
    label: t('app.tasks.detail.priorityLabel'),
    value: t(`app.tasks.priority.${TASK_PRIORITY_KEYS[props.task.priority]}`),
    ...TASK_PRIORITY_META[props.task.priority],
  },
  {
    label: t('app.tasks.due.label'),
    value: dueText.value.label,
    icon: Calendar,
    className: 'text-ink-soft',
  },
])

function saveTitle(): void {
  const next = titleDraft.value
    .replace(/\s+/gu, ' ')
    .trim()
  if (next === '' || next === props.task.title) {
    titleDraft.value = props.task.title
    return
  }
  titleDraft.value = next
  emit('update', { title: next })
}

function onTitleFocus(): void {
  titleFocused.value = true
}

function onTitleBlur(): void {
  titleFocused.value = false
  saveTitle()
}

function onTitleKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter' && !event.isComposing && event.target instanceof HTMLInputElement) {
    event.preventDefault()
    event.target.blur()
  }
}

function onStatus(value: string | undefined): void {
  if (value !== undefined && isTaskStatus(value) && value !== props.task.status) {
    emit('update', { status: value })
  }
}

function onPriority(value: string | undefined): void {
  if (value === undefined) {
    return
  }
  const priority = Number(value)
  if (isTaskPriority(priority) && priority !== props.task.priority) {
    emit('update', { priority })
  }
}

async function startDescriptionEdit(event: Event): Promise<void> {
  if (props.readonly || (event.target instanceof Element && event.target.closest('a'))) {
    return
  }
  event.preventDefault()
  descriptionDraft.value = props.task.description
  editingDescription.value = true
  await nextTick()
  descriptionInput.value?.focus()
}

function saveDescription(): void {
  if (!editingDescription.value) {
    return
  }
  editingDescription.value = false
  const next = descriptionDraft.value.trim() === ''
    ? ''
    : descriptionDraft.value
  if (next !== props.task.description) {
    emit('update', { description: next })
  }
}

function cancelDescription(): void {
  editingDescription.value = false
}

function onDescriptionKeydown(event: KeyboardEvent): void {
  if (event.isComposing) {
    return
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    cancelDescription()
    return
  }
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
    event.preventDefault()
    saveDescription()
  }
}

function formatTimestamp(value: string): string {
  return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(new Date(value))
}

function closePanel(): void {
  if (titleFocused.value) {
    saveTitle()
  }
  saveDescription()
  emit('close')
}

function onOpenChange(open: boolean): void {
  if (!open) {
    closePanel()
  }
}
</script>

<template>
  <Modal
    :open="true"
    :title="props.task.title"
    :title-visible="false"
    size="full"
    @update:open="onOpenChange"
  >
    <template #header-title>
      <p v-if="props.readonly" class="break-words text-[22px] font-semibold leading-tight text-ink">
        {{ props.task.title }}
      </p>
      <div v-else class="-ml-2">
        <Input
          v-model="titleDraft"
          variant="plain"
          :maxlength="TASK_TITLE_MAX_LENGTH"
          :placeholder="t('app.tasks.detail.titlePlaceholder')"
          :aria-label="t('app.tasks.detail.titleLabel')"
          class="block h-10 px-2 text-[22px] font-semibold leading-tight"
          @focus="onTitleFocus"
          @blur="onTitleBlur"
          @keydown="onTitleKeydown"
        />
      </div>
    </template>

    <template v-if="!props.readonly" #header-actions>
      <Button type="button" variant="danger-soft" @click="emit('remove')">
        <Trash2 class="size-4 shrink-0" :stroke-width="1.8" aria-hidden="true" />
        {{ t('app.tasks.detail.delete') }}
      </Button>
    </template>

    <div class="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_auto]">
      <div class="min-w-0">
        <div>
          <Textarea
            v-if="editingDescription"
            ref="descriptionInput"
            v-model="descriptionDraft"
            :maxlength="TASK_DESCRIPTION_MAX_LENGTH"
            :placeholder="t('app.tasks.detail.descriptionPlaceholder')"
            :aria-label="t('app.tasks.detail.descriptionLabel')"
            :rows="1"
            :class="descriptionLayout"
            @blur="saveDescription"
            @keydown="onDescriptionKeydown"
          />

          <div
            v-show="!editingDescription"
            class="w-full rounded-xl bg-surface text-ink shadow-field"
            :class="[descriptionLayout, !props.readonly && 'cursor-text transition-shadow outline-none hover:shadow-field-hover focus-visible:shadow-field-focus']"
            :role="props.readonly ? undefined : 'textbox'"
            :aria-readonly="props.readonly ? undefined : true"
            :aria-multiline="props.readonly ? undefined : true"
            :tabindex="props.readonly ? undefined : 0"
            :aria-label="props.readonly ? undefined : t('app.tasks.detail.descriptionLabel')"
            @click="startDescriptionEdit"
            @keydown.enter="startDescriptionEdit"
          >
            <MarkdownContent
              v-if="props.task.description"
              :content="props.task.description"
              variant="task"
            />
            <p v-else class="text-muted">
              {{ t('app.tasks.detail.descriptionEmpty') }}
            </p>
          </div>
        </div>

        <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] leading-[18px] text-muted">
          <span>{{ t('app.tasks.detail.createdAt', { date: formatTimestamp(props.task.createdAt) }) }}</span>
          <span>{{ t('app.tasks.detail.updatedAt', { date: formatTimestamp(props.task.updatedAt) }) }}</span>
        </div>
      </div>

      <aside class="min-w-0 self-start md:w-64">
        <div v-if="props.readonly" class="flex flex-col gap-1">
          <div
            v-for="property in readonlyProperties"
            :key="property.label"
            class="flex min-h-8 items-center gap-2 px-2 text-[13px] text-ink-soft"
          >
            <component
              :is="property.icon"
              class="size-4 shrink-0"
              :class="property.className"
              :stroke-width="1.8"
              aria-hidden="true"
            />
            <span class="sr-only">{{ property.label }}</span>
            <span>{{ property.value }}</span>
          </div>
        </div>
        <div v-else class="flex flex-col gap-1">
          <Select
            :model-value="props.task.status"
            :options="statusOptions"
            :aria-label="t('app.tasks.detail.statusLabel')"
            variant="plain"
            @update:model-value="onStatus"
          />

          <Select
            :model-value="String(props.task.priority)"
            :options="priorityOptions"
            :aria-label="t('app.tasks.detail.priorityLabel')"
            variant="plain"
            @update:model-value="onPriority"
          />

          <TaskDueDatePicker
            :due-date="props.task.dueDate"
            :recurrence="props.task.recurrence"
            :today-key="props.todayKey"
            @change="emit('update', $event)"
          >
            <button
              type="button"
              class="flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 text-left text-[13px] transition-colors hover:bg-fill hover:text-ink focus-visible:bg-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              :class="props.task.dueDate ? 'text-ink-soft' : 'text-muted'"
              :aria-label="dueTriggerLabel"
            >
              <span class="flex min-w-0 items-center gap-2">
                <Calendar
                  class="size-4 shrink-0"
                  :stroke-width="1.8"
                  aria-hidden="true"
                />
                <span class="truncate">{{ dueLabel }}</span>
              </span>
              <ChevronDown class="size-4 shrink-0 text-muted" :stroke-width="1.8" aria-hidden="true" />
            </button>
          </TaskDueDatePicker>
        </div>
      </aside>
    </div>
  </Modal>
</template>
