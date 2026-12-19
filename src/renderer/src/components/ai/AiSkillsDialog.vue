<script setup lang="ts">
/**
 * AI skill management dialog: lists the unified local skill library with AI fields (handle, pin,
 * invocation, model exposure) and edits them through the skills IPC surface.
 *
 * Up to four skills can be pinned as quick slots in the panel; the library itself has no small
 * count cap. Validation failures are shown in place, and server failures surface inside the form.
 */

import type { AiSkill, AiSkillDraft, SkillValidationCode } from '@renderer/composables/useScriptAiSkills'
import type { SkillInvocation } from '@shared/types'
import Button from '@renderer/components/ui/Button.vue'
import Input from '@renderer/components/ui/Input.vue'
import Modal from '@renderer/components/ui/Modal.vue'
import Select from '@renderer/components/ui/Select.vue'
import Switch from '@renderer/components/ui/Switch.vue'
import Textarea from '@renderer/components/ui/Textarea.vue'
import {
  isSkillHandleTaken,
  MAX_PINNED_SKILLS,
  MAX_SKILL_ARGUMENTS_HINT,
  MAX_SKILL_DESCRIPTION,
  MAX_SKILL_HANDLE,
  MAX_SKILL_LABEL,
  MAX_SKILL_PROMPT,
  normalizeSkillHandle,
  useScriptAiSkills,
} from '@renderer/composables/useScriptAiSkills'
import { useToast } from '@renderer/composables/useToast'
import { Pencil, Pin, PinOff, Plus, Trash2 } from 'lucide-vue-next'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{ open: boolean }>()

const emit = defineEmits<{ 'update:open': [value: boolean] }>()

const {
  skills,
  pinnedCount,
  refresh,
  togglePin,
  addSkill,
  updateSkill,
  removeSkill,
} = useScriptAiSkills()

const toast = useToast()
const { t } = useI18n()

const mode = ref<'list' | 'form'>('list')
const editingId = ref('')
const confirmingId = ref('')
const expandedId = ref('')
const saving = ref(false)

const keyword = ref('')
const label = ref('')
const handle = ref('')
const description = ref('')
const body = ref('')
const argumentsHint = ref('')
const invocation = ref<SkillInvocation>('both')
const exposed = ref(true)
const errorCode = ref<SkillValidationCode | ''>('')
const errorMax = ref<number | undefined>(undefined)
const nameInput = ref<{ focus: () => void } | null>(null)

const isEditing = computed(() => editingId.value !== '')

const isEditingCore = computed(() =>
  isEditing.value && skills.value.find(skill => skill.id === editingId.value)?.isCore === true,
)

const formattedHandle = computed(() => normalizeSkillHandle(handle.value))

const handleTaken = computed(() => isSkillHandleTaken(skills.value, handle.value, editingId.value))

const canSave = computed(() =>
  label.value.trim() !== ''
  && formattedHandle.value !== ''
  && body.value.trim() !== ''
  && description.value.trim().length <= MAX_SKILL_DESCRIPTION
  && argumentsHint.value.trim().length <= MAX_SKILL_ARGUMENTS_HINT
  && !handleTaken.value,
)

const showSearch = computed(() => skills.value.length > 6)

const filteredSkills = computed(() => {
  const query = keyword.value.trim().toLowerCase()
  if (!query)
    return skills.value
  return skills.value.filter(skill =>
    skill.label.toLowerCase().includes(query)
    || skill.handle.toLowerCase().includes(query)
    || skill.description.toLowerCase().includes(query)
    || skill.prompt.toLowerCase().includes(query),
  )
})

const invocationOptions = computed(() => [
  {
    value: 'user',
    label: t('script.editor.ai.skillsDialog.invocationUser'),
  },
  {
    value: 'model',
    label: t('script.editor.ai.skillsDialog.invocationModel'),
  },
  {
    value: 'both',
    label: t('script.editor.ai.skillsDialog.invocationBoth'),
  },
])

const invocationModel = computed({
  get: () => invocation.value as string,
  set: (value: string | undefined) => {
    if (value === 'user' || value === 'model' || value === 'both')
      invocation.value = value
  },
})

const exposedDisabled = computed(() => invocation.value !== 'both')

const exposedHint = computed(() => {
  if (invocation.value === 'user')
    return t('script.editor.ai.skillsDialog.exposedUserHint')
  if (invocation.value === 'model')
    return t('script.editor.ai.skillsDialog.exposedModelHint')
  return t('script.editor.ai.skillsDialog.exposedHint')
})

const title = computed(() => {
  if (mode.value === 'list')
    return t('script.editor.ai.skillsDialog.listTitle')
  return isEditing.value
    ? t('script.editor.ai.skillsDialog.editTitle')
    : t('script.editor.ai.skillsDialog.createTitle')
})

const errorText = computed(() => errorCode.value === ''
  ? ''
  : t(`script.editor.ai.skillsDialog.validation.${errorCode.value}`, { max: errorMax.value ?? 0 }))

function invocationLabel(value: SkillInvocation): string {
  if (value === 'user')
    return t('script.editor.ai.skillsDialog.invocationUser')
  if (value === 'model')
    return t('script.editor.ai.skillsDialog.invocationModel')
  return t('script.editor.ai.skillsDialog.invocationBoth')
}

function showFailure(code: SkillValidationCode, max?: number): void {
  errorCode.value = code
  errorMax.value = max
}

function translateFailure(code: SkillValidationCode, max?: number): string {
  return t(`script.editor.ai.skillsDialog.validation.${code}`, { max: max ?? 0 })
}

function backToList(): void {
  mode.value = 'list'
  editingId.value = ''
  confirmingId.value = ''
  errorCode.value = ''
}

async function startCreate(): Promise<void> {
  mode.value = 'form'
  editingId.value = ''
  label.value = ''
  handle.value = ''
  description.value = ''
  body.value = ''
  argumentsHint.value = ''
  invocation.value = 'both'
  exposed.value = true
  errorCode.value = ''
  await nextTick()
  nameInput.value?.focus()
}

async function startEdit(skill: AiSkill): Promise<void> {
  mode.value = 'form'
  editingId.value = skill.id
  label.value = skill.label
  handle.value = skill.handle
  description.value = skill.description
  body.value = skill.prompt
  argumentsHint.value = skill.argumentsHint
  invocation.value = skill.invocation
  exposed.value = skill.exposed
  errorCode.value = ''
  await nextTick()
  nameInput.value?.focus()
}

function formatHandle(): void {
  handle.value = normalizeSkillHandle(handle.value)
}

async function save(): Promise<void> {
  if (saving.value)
    return
  const draft: AiSkillDraft = {
    label: label.value,
    handle: handle.value,
    description: description.value,
    prompt: body.value,
    argumentsHint: argumentsHint.value,
    invocation: invocation.value,
    exposed: exposed.value,
  }
  const editing = isEditing.value
  saving.value = true
  try {
    const result = editing
      ? await updateSkill(editingId.value, draft)
      : await addSkill(draft)
    if (!result.ok) {
      showFailure(result.code, result.max)
      return
    }
    backToList()
    if (editing) {
      toast.show({
        tone: 'success',
        title: t('script.editor.ai.skillsDialog.updated'),
      })
      return
    }
    toast.show({
      tone: 'success',
      title: result.pinned === false
        ? t('script.editor.ai.skillsDialog.addedUnpinned')
        : t('script.editor.ai.skillsDialog.addedPinned'),
    })
  }
  finally {
    saving.value = false
  }
}

async function handlePin(id: string): Promise<void> {
  const result = await togglePin(id)
  if (!result.ok) {
    toast.show({
      tone: 'error',
      title: result.code === 'failed'
        ? t('script.editor.ai.skillsDialog.pinFailed')
        : translateFailure(result.code, result.max),
    })
  }
}

async function confirmRemove(id: string): Promise<void> {
  const removed = await removeSkill(id)
  confirmingId.value = ''
  toast.show(removed
    ? {
        tone: 'success',
        title: t('script.editor.ai.skillsDialog.deleted'),
      }
    : {
        tone: 'error',
        title: t('script.editor.ai.skillsDialog.deleteFailed'),
      })
}

watch([
  label,
  handle,
  description,
  body,
  argumentsHint,
], () => {
  errorCode.value = ''
})

watch(invocation, (value) => {
  if (value === 'user')
    exposed.value = false
  else if (value === 'model')
    exposed.value = true
})

watch(() => props.open, (open) => {
  if (!open)
    return
  backToList()
  keyword.value = ''
  expandedId.value = ''
  void refresh().catch(() => {
    toast.show({
      tone: 'error',
      title: t('script.editor.ai.skillsLoadFailed'),
    })
  })
})
</script>

<template>
  <Modal
    :open="props.open"
    :title="title"
    size="md"
    @update:open="emit('update:open', $event)"
  >
    <div v-if="mode === 'list'">
      <Input
        v-if="showSearch"
        v-model="keyword"
        type="search"
        :placeholder="$t('script.editor.ai.skillsDialog.searchPlaceholder')"
        :aria-label="$t('script.editor.ai.skillsDialog.searchAriaLabel')"
      />

      <div v-if="filteredSkills.length > 0" :class="showSearch ? 'mt-4' : ''">
        <div class="flex items-baseline justify-between px-0.5">
          <h3 class="text-[12px] font-medium text-muted">
            {{ $t('script.editor.ai.skillsDialog.allSkills') }}
          </h3>
          <span class="text-[12px] text-muted">
            {{ $t('script.editor.ai.skillsDialog.pinnedCount', { count: pinnedCount, max: MAX_PINNED_SKILLS }) }}
          </span>
        </div>

        <ul class="mt-2 divide-y divide-line overflow-hidden rounded-xl border border-line">
          <li v-for="skill in filteredSkills" :key="skill.id" class="flex items-start gap-3 px-3 py-2.5">
            <button
              type="button"
              :aria-label="skill.pinned
                ? $t('script.editor.ai.skillsDialog.unpinAriaLabel', { name: skill.label })
                : $t('script.editor.ai.skillsDialog.pinAriaLabel', { name: skill.label })"
              :aria-pressed="skill.pinned"
              class="mt-0.5 inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-surface-2"
              :class="skill.pinned ? 'text-accent-soft-foreground' : 'text-muted hover:text-ink'"
              @click="handlePin(skill.id)"
            >
              <Pin v-if="skill.pinned" class="size-3.5" :stroke-width="1.8" aria-hidden="true" />
              <PinOff v-else class="size-3.5" :stroke-width="1.8" aria-hidden="true" />
            </button>

            <div class="min-w-0 flex-1">
              <p class="truncate text-[13.5px] font-medium text-ink">
                {{ skill.label }}
                <span class="ml-1.5 text-[12px] font-normal text-muted">/{{ skill.handle }}</span>
              </p>
              <div class="mt-1 flex flex-wrap items-center gap-1">
                <span class="rounded-md border border-line bg-surface-2 px-1.5 py-0.5 text-[10.5px] leading-4 text-muted">
                  {{ invocationLabel(skill.invocation) }}
                </span>
                <span
                  v-if="skill.invocation !== 'user' && skill.exposed"
                  class="rounded-md border border-accent/30 bg-accent-soft px-1.5 py-0.5 text-[10.5px] leading-4 text-accent-soft-foreground"
                >
                  {{ $t('script.editor.ai.skillsDialog.exposedBadge') }}
                </span>
                <span
                  v-if="!skill.enabled"
                  class="rounded-md border border-line bg-surface-2 px-1.5 py-0.5 text-[10.5px] leading-4 text-muted"
                >
                  {{ $t('script.editor.ai.skillsDialog.disabledBadge') }}
                </span>
              </div>
              <button
                type="button"
                class="mt-1 block w-full cursor-pointer text-left text-[13px] leading-relaxed text-ink-soft transition-colors hover:text-ink"
                :aria-expanded="expandedId === skill.id"
                @click="expandedId = expandedId === skill.id ? '' : skill.id"
              >
                <span :class="expandedId === skill.id ? 'block whitespace-pre-wrap' : 'line-clamp-2'">{{ skill.prompt }}</span>
              </button>
              <p v-if="skill.argumentsHint" class="mt-1 truncate text-[12px] text-muted">
                {{ $t('script.editor.ai.skillsDialog.argumentsHintInline', { hint: skill.argumentsHint }) }}
              </p>
            </div>

            <div class="flex shrink-0 items-center gap-1">
              <template v-if="confirmingId === skill.id">
                <button
                  type="button"
                  class="h-7 cursor-pointer rounded-md px-2 text-[12px] font-semibold text-accent-soft-foreground transition-colors hover:bg-accent-soft"
                  @click="confirmRemove(skill.id)"
                >
                  {{ $t('script.editor.ai.skillsDialog.delete') }}
                </button>
                <button
                  type="button"
                  class="h-7 cursor-pointer rounded-md px-2 text-[12px] text-muted transition-colors hover:bg-surface-2"
                  @click="confirmingId = ''"
                >
                  {{ $t('script.editor.ai.skillsDialog.cancel') }}
                </button>
              </template>

              <template v-else>
                <button
                  type="button"
                  class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                  :aria-label="$t('script.editor.ai.skillsDialog.editAriaLabel', { name: skill.label })"
                  @click="startEdit(skill)"
                >
                  <Pencil class="size-3.5" :stroke-width="1.8" aria-hidden="true" />
                </button>
                <button
                  v-if="!skill.isCore"
                  type="button"
                  class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-danger"
                  :aria-label="$t('script.editor.ai.skillsDialog.deleteAriaLabel', { name: skill.label })"
                  @click="confirmingId = skill.id"
                >
                  <Trash2 class="size-3.5" :stroke-width="1.8" aria-hidden="true" />
                </button>
              </template>
            </div>
          </li>
        </ul>
      </div>

      <p v-else-if="keyword" class="py-8 text-center text-[13.5px] text-muted">
        {{ $t('script.editor.ai.skillsDialog.noMatches') }}
      </p>

      <div v-else class="rounded-xl border border-dashed border-line px-3 py-4 text-center">
        <p class="text-[13px] text-ink-soft">
          {{ $t('script.editor.ai.skillsDialog.empty') }}
        </p>
        <p class="mt-1 text-[12px] leading-relaxed text-muted">
          {{ $t('script.editor.ai.skillsDialog.emptyHint') }}
        </p>
      </div>
    </div>

    <form v-else @submit.prevent="save">
      <p v-if="isEditingCore" class="mb-4 rounded-lg border border-line bg-surface-2 px-3 py-2 text-[12px] leading-relaxed text-muted">
        {{ $t('script.editor.ai.skillsDialog.coreLocked') }}
      </p>
      <label class="block text-[12.5px] font-medium text-ink-soft" for="script-ai-skill-name">
        {{ $t('script.editor.ai.skillsDialog.nameLabel') }}
      </label>
      <Input
        id="script-ai-skill-name"
        ref="nameInput"
        v-model="label"
        class="mt-2"
        :placeholder="$t('script.editor.ai.skillsDialog.namePlaceholder')"
        :maxlength="MAX_SKILL_LABEL"
        :disabled="isEditingCore"
      />

      <label class="mt-4 block text-[12.5px] font-medium text-ink-soft" for="script-ai-skill-handle">
        {{ $t('script.editor.ai.skillsDialog.handleLabel') }}
      </label>
      <div class="mt-2 flex items-center gap-2">
        <span class="shrink-0 text-[13.5px] text-muted">/</span>
        <Input
          id="script-ai-skill-handle"
          v-model="handle"
          class="flex-1"
          :placeholder="$t('script.editor.ai.skillsDialog.handlePlaceholder')"
          :maxlength="MAX_SKILL_HANDLE"
          :invalid="handleTaken"
          :disabled="isEditingCore"
          @blur="formatHandle"
        />
      </div>
      <p class="mt-1.5 text-[12px] leading-relaxed" :class="handleTaken ? 'text-danger' : 'text-muted'">
        <template v-if="handleTaken">
          {{ $t('script.editor.ai.skillsDialog.handleTaken') }}
        </template>
        <template v-else>
          {{ $t('script.editor.ai.skillsDialog.handleHintPrefix') }}<span class="font-medium text-ink-soft">/{{ formattedHandle || $t('script.editor.ai.skillsDialog.handleFallback') }}</span>{{ $t('script.editor.ai.skillsDialog.handleHintSuffix') }}
        </template>
      </p>

      <label class="mt-4 block text-[12.5px] font-medium text-ink-soft" for="script-ai-skill-description">
        {{ $t('script.editor.ai.skillsDialog.descriptionLabel') }}
      </label>
      <Input
        id="script-ai-skill-description"
        v-model="description"
        class="mt-2"
        :placeholder="$t('script.editor.ai.skillsDialog.descriptionPlaceholder')"
        :maxlength="MAX_SKILL_DESCRIPTION"
        :disabled="isEditingCore"
      />

      <label class="mt-4 block text-[12.5px] font-medium text-ink-soft" for="script-ai-skill-prompt">
        {{ $t('script.editor.ai.skillsDialog.instructionLabel') }}
      </label>
      <Textarea
        id="script-ai-skill-prompt"
        v-model="body"
        class="mt-2"
        :rows="6"
        :maxlength="MAX_SKILL_PROMPT"
        :placeholder="$t('script.editor.ai.skillsDialog.instructionPlaceholder')"
        :disabled="isEditingCore"
      />
      <p class="mt-1.5 text-[12px] leading-relaxed text-muted">
        {{ $t('script.editor.ai.skillsDialog.variablesHint') }}
      </p>

      <label class="mt-4 block text-[12.5px] font-medium text-ink-soft" for="script-ai-skill-args-hint">
        {{ $t('script.editor.ai.skillsDialog.argumentsHintLabel') }}
      </label>
      <Input
        id="script-ai-skill-args-hint"
        v-model="argumentsHint"
        class="mt-2"
        :placeholder="$t('script.editor.ai.skillsDialog.argumentsHintPlaceholder')"
        :maxlength="MAX_SKILL_ARGUMENTS_HINT"
      />

      <div class="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label class="block text-[12.5px] font-medium text-ink-soft" for="script-ai-skill-invocation">
            {{ $t('script.editor.ai.skillsDialog.invocationLabel') }}
          </label>
          <Select
            id="script-ai-skill-invocation"
            v-model="invocationModel"
            class="mt-2"
            :options="invocationOptions"
            :aria-label="$t('script.editor.ai.skillsDialog.invocationLabel')"
          />
        </div>
        <div class="flex flex-col justify-end">
          <div class="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2">
            <span class="text-[12.5px] font-medium text-ink-soft">
              {{ $t('script.editor.ai.skillsDialog.exposedLabel') }}
            </span>
            <Switch
              v-model="exposed"
              :disabled="exposedDisabled"
              :aria-label="$t('script.editor.ai.skillsDialog.exposedLabel')"
            />
          </div>
        </div>
      </div>
      <p class="mt-1.5 text-[12px] leading-relaxed text-muted">
        {{ exposedHint }}
      </p>

      <p v-if="errorText" class="mt-2 text-[13px] text-danger">
        {{ errorText }}
      </p>
    </form>

    <template #footer="{ close }">
      <template v-if="mode === 'list'">
        <Button variant="ghost" size="sm" @click="close">
          {{ $t('script.editor.ai.skillsDialog.done') }}
        </Button>
        <Button variant="primary" size="sm" @click="startCreate">
          <Plus class="size-4" :stroke-width="1.8" aria-hidden="true" />
          {{ $t('script.editor.ai.skillsDialog.createTitle') }}
        </Button>
      </template>

      <template v-else>
        <Button variant="ghost" size="sm" @click="backToList">
          {{ $t('script.editor.ai.skillsDialog.cancel') }}
        </Button>
        <Button variant="primary" size="sm" :disabled="!canSave || saving" @click="save">
          {{ isEditing ? $t('script.editor.ai.skillsDialog.saveChanges') : $t('script.editor.ai.skillsDialog.save') }}
        </Button>
      </template>
    </template>
  </Modal>
</template>
