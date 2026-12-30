<script setup lang="ts">
/**
 * Task detail panel: inline title, status and priority selects, due-date popover, and a
 * click-to-edit Markdown description.
 *
 * Title and description save on blur or the save shortcut, never per keystroke, because every task
 * mutation rewrites the whole local graph. The preview reads the persisted description.
 */

import type { TaskDto, TaskUpdateInput } from '@shared/types'
import MarkdownContent from '@renderer/components/markdown/MarkdownContent.vue'
import TaskDueDatePicker from '@renderer/components/tasks/TaskDueDatePicker.vue'
import Button from '@renderer/components/ui/Button.vue'
import Field from '@renderer/components/ui/Field.vue'
import IconButton from '@renderer/components/ui/IconButton.vue'
import Input from '@renderer/components/ui/Input.vue'
import Select from '@renderer/components/ui/Select.vue'
import Textarea from '@renderer/components/ui/Textarea.vue'
import {
  formatDueDateLabel,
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
import { Calendar, Trash2, X } from 'lucide-vue-next'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  task: TaskDto
  todayKey: string
}>()

const emit = defineEmits<{
  close: []
  update: [input: TaskUpdateInput]
  remove: []
}>()

const { t, locale } = useI18n()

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

const dueLabel = computed(() => props.task.dueDate === null
  ? t('app.tasks.due.set')
  : formatDueDateLabel(props.task.dueDate, props.todayKey, locale.value, {
      today: t('app.tasks.due.today'),
      tomorrow: t('app.tasks.due.tomorrow'),
    }))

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

function onDueDate(value: string | null): void {
  emit('update', { dueDate: value })
}

async function startDescriptionEdit(event: Event): Promise<void> {
  if (event.target instanceof Element && event.target.closest('a')) {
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
</script>

<template>
  <aside
    class="absolute inset-y-0 right-0 z-20 flex w-[380px] max-w-[85%] flex-col border-l border-line bg-surface shadow-overlay"
    :aria-label="t('app.tasks.detail.regionAria')"
    @keydown.esc.stop="closePanel"
  >
    <header class="flex items-start gap-2 px-4 pt-4">
      <div class="min-w-0 flex-1">
        <Input
          v-model="titleDraft"
          :maxlength="TASK_TITLE_MAX_LENGTH"
          :placeholder="t('app.tasks.detail.titlePlaceholder')"
          :aria-label="t('app.tasks.detail.titleLabel')"
          class="h-9 text-[14px] font-medium"
          @focus="onTitleFocus"
          @blur="onTitleBlur"
          @keydown="onTitleKeydown"
        />
      </div>
      <IconButton :label="t('app.tasks.detail.close')" class="size-7" @click="closePanel">
        <X class="size-4" :stroke-width="1.8" />
      </IconButton>
    </header>

    <div class="min-h-0 flex-1 overflow-y-auto px-4 py-4">
      <div class="grid grid-cols-2 gap-3">
        <Field :label="t('app.tasks.detail.statusLabel')">
          <Select
            :model-value="props.task.status"
            :options="statusOptions"
            :aria-label="t('app.tasks.detail.statusLabel')"
            @update:model-value="onStatus"
          />
        </Field>
        <Field :label="t('app.tasks.detail.priorityLabel')">
          <Select
            :model-value="String(props.task.priority)"
            :options="priorityOptions"
            :aria-label="t('app.tasks.detail.priorityLabel')"
            @update:model-value="onPriority"
          />
        </Field>
      </div>

      <div class="mt-3">
        <Field :label="t('app.tasks.detail.dueLabel')">
          <TaskDueDatePicker
            :due-date="props.task.dueDate"
            :today-key="props.todayKey"
            @select="onDueDate"
          >
            <button
              type="button"
              class="flex h-9 w-full cursor-pointer items-center gap-2 rounded-xl bg-surface px-3 text-[14px] shadow-field transition-shadow outline-none hover:shadow-field-hover focus-visible:shadow-field-focus"
              :class="props.task.dueDate ? 'text-ink' : 'text-muted'"
              :aria-label="t('app.tasks.due.label')"
            >
              <Calendar class="size-4 shrink-0" :stroke-width="1.8" />
              {{ dueLabel }}
            </button>
          </TaskDueDatePicker>
        </Field>
      </div>

      <div class="mt-4">
        <p class="mb-1.5 text-[13px] font-medium text-ink-soft">
          {{ t('app.tasks.detail.descriptionLabel') }}
        </p>

        <Textarea
          v-if="editingDescription"
          ref="descriptionInput"
          v-model="descriptionDraft"
          :maxlength="TASK_DESCRIPTION_MAX_LENGTH"
          :placeholder="t('app.tasks.detail.descriptionPlaceholder')"
          :aria-label="t('app.tasks.detail.descriptionLabel')"
          :rows="8"
          class="h-40 text-[14px]"
          @blur="saveDescription"
          @keydown="onDescriptionKeydown"
        />

        <div
          v-else
          class="h-40 cursor-text overflow-y-auto rounded-xl bg-surface px-3.5 py-3 text-[14px] leading-6 text-ink shadow-field transition-shadow outline-none hover:shadow-field-hover focus-visible:shadow-field-focus"
          role="textbox"
          aria-readonly="true"
          tabindex="0"
          :aria-label="t('app.tasks.detail.descriptionLabel')"
          @click="startDescriptionEdit"
          @keydown.enter="startDescriptionEdit"
        >
          <MarkdownContent v-if="props.task.description" :content="props.task.description" />
          <p v-else class="text-[13px] text-muted">
            {{ t('app.tasks.detail.descriptionEmpty') }}
          </p>
        </div>
      </div>

      <div class="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
        <span>{{ t('app.tasks.detail.createdAt', { date: formatTimestamp(props.task.createdAt) }) }}</span>
        <span>{{ t('app.tasks.detail.updatedAt', { date: formatTimestamp(props.task.updatedAt) }) }}</span>
      </div>

      <Button
        variant="danger-soft"
        size="sm"
        class="mt-4 w-full"
        @click="emit('remove')"
      >
        <Trash2 class="size-4" :stroke-width="1.8" />
        {{ t('app.tasks.detail.delete') }}
      </Button>
    </div>
  </aside>
</template>
