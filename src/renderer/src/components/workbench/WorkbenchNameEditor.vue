<script setup lang="ts">
/**
 * Inline script name editor at the top of the project home page.
 *
 * Enter or blur saves through the same shared name rule as the workspace dialogs; Escape restores
 * the stored name. Failures stay inline so the user can correct the name without reopening.
 */

import type { ScriptNameRejection } from '@shared/utils/script-name'
import Input from '@renderer/components/ui/Input.vue'
import { useScriptDetail } from '@renderer/composables/useScriptDetail'
import { ApiError, call } from '@renderer/lib/api'
import { SCRIPT_NAME_MAX_LENGTH } from '@shared/types'
import { checkScriptName } from '@shared/utils/script-name'
import { FileText, Pencil } from 'lucide-vue-next'
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const NAME_ERROR_KEYS: Record<ScriptNameRejection, string> = {
  'required': 'script.shell.nameEditor.error.required',
  'too-long': 'script.shell.nameEditor.error.tooLong',
  'symbols-only': 'script.shell.nameEditor.error.symbolsOnly',
}

const { t } = useI18n()
const { detail, scriptId, refresh } = useScriptDetail()

const editing = ref(false)
const draft = ref('')
const saving = ref(false)
const error = ref('')
const input = ref<InstanceType<typeof Input> | null>(null)

const count = computed(() => [...draft.value].length)
const hint = computed(() => t('script.shell.nameEditor.hint', {
  count: count.value,
  max: SCRIPT_NAME_MAX_LENGTH,
}))

const nameCheck = computed(() => checkScriptName(draft.value))

const validationError = computed(() => {
  if (nameCheck.value.ok) {
    return ''
  }
  return t(NAME_ERROR_KEYS[nameCheck.value.reason], { max: SCRIPT_NAME_MAX_LENGTH })
})

const displayError = computed(() => error.value || validationError.value)

function mapServerError(cause: unknown): string {
  if (cause instanceof ApiError) {
    switch (cause.name) {
      case 'SCRIPT_NAME_REQUIRED':
        return t('script.shell.nameEditor.error.required')
      case 'SCRIPT_NAME_TOO_LONG':
        return t('script.shell.nameEditor.error.tooLong', { max: SCRIPT_NAME_MAX_LENGTH })
      case 'SCRIPT_NAME_SYMBOLS_ONLY':
        return t('script.shell.nameEditor.error.symbolsOnly')
      default:
        break
    }
  }
  return t('script.shell.nameEditor.error.retry')
}

async function startEdit(): Promise<void> {
  if (!detail.value || saving.value) {
    return
  }
  draft.value = detail.value.name
  error.value = ''
  editing.value = true
  await nextTick()
  input.value?.focus()
}

function cancel(): void {
  if (saving.value) {
    return
  }
  editing.value = false
  draft.value = detail.value?.name ?? ''
  error.value = ''
}

async function submit(): Promise<void> {
  if (saving.value) {
    return
  }
  const checked = checkScriptName(draft.value)
  if (!checked.ok) {
    return
  }
  if (checked.value === detail.value?.name) {
    editing.value = false
    error.value = ''
    return
  }

  saving.value = true
  error.value = ''
  try {
    const updated = await call(window.api.scripts.update(scriptId.value, { name: checked.value }))
    if (detail.value) {
      detail.value = {
        ...detail.value,
        name: updated.name,
        updatedAt: updated.updatedAt,
      }
    }
    await refresh()
    editing.value = false
  }
  catch (cause) {
    error.value = mapServerError(cause)
  }
  finally {
    saving.value = false
  }
}

function onBlur(): void {
  if (saving.value || !editing.value) {
    return
  }
  const checked = checkScriptName(draft.value)
  if (!checked.ok) {
    return
  }
  if (checked.value === detail.value?.name) {
    editing.value = false
    error.value = ''
    return
  }
  void submit()
}
</script>

<template>
  <div class="min-w-0">
    <template v-if="editing">
      <div class="space-y-1">
        <div class="flex items-center gap-2">
          <FileText class="size-4 shrink-0 text-muted" :stroke-width="1.8" />
          <span class="shrink-0 text-[14px] text-muted">
            {{ t('script.shell.nameEditor.label') }}
          </span>
          <Input
            ref="input"
            v-model="draft"
            :maxlength="SCRIPT_NAME_MAX_LENGTH"
            :disabled="saving"
            :invalid="Boolean(displayError)"
            :aria-label="t('script.shell.nameEditor.inputAriaLabel')"
            class="h-10 min-w-0 flex-1 rounded-lg px-3 text-[18px] font-semibold"
            @keydown.enter.prevent="submit"
            @keydown.esc.prevent="cancel"
            @blur="onBlur"
          />
        </div>
        <p class="px-1 font-mono text-[10.5px] text-muted">
          {{ hint }}
        </p>
        <p v-if="displayError" role="alert" class="px-1 text-[11px] leading-4 text-danger">
          {{ displayError }}
        </p>
      </div>
    </template>

    <button
      v-else
      type="button"
      class="group flex w-full cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1.5 text-left transition-colors hover:bg-fill"
      :title="t('script.shell.nameEditor.buttonTitle')"
      :aria-label="t('script.shell.nameEditor.buttonAriaLabel')"
      @click="startEdit"
    >
      <FileText class="size-4 shrink-0 text-muted" :stroke-width="1.8" />
      <span class="shrink-0 text-[14px] text-muted">
        {{ t('script.shell.nameEditor.label') }}
      </span>
      <span class="min-w-0 flex-1 truncate text-[20px] font-semibold text-ink">
        {{ detail?.name }}
      </span>
      <Pencil class="size-4 shrink-0 text-muted opacity-0 transition-opacity group-hover:opacity-100" :stroke-width="1.8" />
    </button>
  </div>
</template>
