<script setup lang="ts">
/**
 * Story outline page: Markdown editing with live character count, manual and keyboard save, and a
 * three-way leave confirmation when unsaved edits exist.
 *
 * The draft lives here while useScriptOutline owns the persisted copy; the leave guard compares the
 * two and blocks route changes until the user stays, discards or saves.
 */

import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import MarkdownField from '@renderer/components/ui/MarkdownField.vue'
import Modal from '@renderer/components/ui/Modal.vue'
import { useScriptDetail } from '@renderer/composables/useScriptDetail'
import { useScriptOutline } from '@renderer/composables/useScriptOutline'
import { useToast } from '@renderer/composables/useToast'
import { SCRIPT_OUTLINE_MAX_LENGTH } from '@shared/types'
import { countScriptChars } from '@shared/utils/script-text'
import { Loader2, Save } from 'lucide-vue-next'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { onBeforeRouteLeave, useRouter } from 'vue-router'

const { t, locale } = useI18n()
const router = useRouter()
const toast = useToast()
const { scriptId, refresh } = useScriptDetail()
const { outline, loading, error, load, save } = useScriptOutline(scriptId)

const draft = ref('')
const savedContent = ref('')
const saving = ref(false)
const saveError = ref('')
let initializedFor = ''

watch(
  outline,
  (value) => {
    if (!value || initializedFor === scriptId.value) {
      return
    }
    initializedFor = scriptId.value
    draft.value = value.content
    savedContent.value = value.content
  },
  { immediate: true },
)

watch(scriptId, () => {
  initializedFor = ''
  draft.value = ''
  savedContent.value = ''
})

const numberFormat = computed(() => new Intl.NumberFormat(locale.value))
const dirty = computed(() => draft.value !== savedContent.value)
const charCount = computed(() => countScriptChars(draft.value))

async function persist(): Promise<boolean> {
  if (saving.value) {
    return false
  }
  const submitted = draft.value
  saving.value = true
  saveError.value = ''
  try {
    const saved = await save(submitted)
    savedContent.value = saved.content
    if (draft.value === submitted) {
      draft.value = saved.content
    }
    await refresh()
    toast.show({
      tone: 'success',
      title: t('script.shell.outline.saveToast'),
    })
    return true
  }
  catch {
    saveError.value = t('script.shell.outline.saveError')
    return false
  }
  finally {
    saving.value = false
  }
}

const leaveOpen = ref(false)
const pendingTo = ref<string | null>(null)
const leaveError = ref('')
const leaveSaving = ref(false)
let bypassGuard = false

onBeforeRouteLeave((to) => {
  if (bypassGuard || !dirty.value) {
    return true
  }
  pendingTo.value = to.fullPath
  leaveError.value = ''
  leaveOpen.value = true
  return false
})

function stay(): void {
  if (leaveSaving.value) {
    return
  }
  leaveOpen.value = false
  pendingTo.value = null
  leaveError.value = ''
}

async function leaveToPending(): Promise<void> {
  const target = pendingTo.value
  leaveOpen.value = false
  leaveError.value = ''
  pendingTo.value = null
  if (!target) {
    return
  }
  bypassGuard = true
  try {
    await router.push(target)
  }
  finally {
    bypassGuard = false
  }
}

async function discardAndLeave(): Promise<void> {
  if (leaveSaving.value) {
    return
  }
  await leaveToPending()
}

async function saveAndLeave(): Promise<void> {
  if (leaveSaving.value) {
    return
  }
  leaveSaving.value = true
  leaveError.value = ''
  const ok = await persist()
  if (ok) {
    await leaveToPending()
  }
  else {
    leaveError.value = saveError.value || t('script.shell.outline.saveError')
  }
  leaveSaving.value = false
}

function onKeydown(event: KeyboardEvent): void {
  if (!(event.metaKey || event.ctrlKey) || event.altKey) {
    return
  }
  if (event.key.toLowerCase() !== 's') {
    return
  }
  event.preventDefault()
  if (!leaveOpen.value && dirty.value && !saving.value) {
    void persist()
  }
}

function onBeforeUnload(event: BeforeUnloadEvent): void {
  if (!dirty.value) {
    return
  }
  event.preventDefault()
  event.returnValue = ''
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('beforeunload', onBeforeUnload)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('beforeunload', onBeforeUnload)
})
</script>

<template>
  <div class="mx-auto flex max-w-3xl flex-col gap-5 px-8 py-8">
    <section class="flex flex-wrap items-start justify-between gap-4">
      <div class="min-w-0">
        <p class="text-[11px] tracking-[0.16em] text-accent uppercase">
          {{ t('script.shell.outline.kicker') }}
        </p>
        <h1 class="mt-2 font-display text-[30px] leading-tight text-ink">
          {{ t('script.shell.outline.title') }}
        </h1>
        <p class="mt-1.5 max-w-2xl text-[13px] leading-6 text-muted">
          {{ t('script.shell.outline.description') }}
        </p>
      </div>
      <Button
        variant="primary"
        size="sm"
        :disabled="!dirty || saving"
        @click="persist"
      >
        <Loader2 v-if="saving" class="size-3.5 animate-spin" />
        <Save v-else class="size-3.5" :stroke-width="1.8" />
        {{ t('script.shell.outline.saveButton') }}
      </Button>
    </section>

    <div
      v-if="loading && !outline"
      class="text-[13px] text-muted"
    >
      {{ t('app.common.loading') }}
    </div>

    <Alert
      v-else-if="error"
      tone="error"
      :message="t('script.shell.outline.loadError')"
    >
      <Button variant="outline" size="sm" class="mt-3" @click="load">
        {{ t('script.shell.common.retry') }}
      </Button>
    </Alert>

    <template v-else>
      <MarkdownField
        v-model="draft"
        :placeholder="t('script.shell.outline.placeholder')"
        :aria-label="t('script.shell.outline.textareaAriaLabel')"
        :maxlength="SCRIPT_OUTLINE_MAX_LENGTH"
        :rows="14"
        size="md"
        :show-counter="false"
      />

      <Alert v-if="saveError" tone="error" inline :message="saveError" />

      <div class="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
        <span class="font-mono text-muted">
          {{ t('script.shell.outline.charCount', { count: numberFormat.format(charCount) }) }}
        </span>
        <span :class="dirty ? 'text-warning' : 'text-muted'">
          {{ dirty ? t('script.shell.outline.dirty') : t('script.shell.outline.clean') }}
        </span>
      </div>
    </template>

    <Modal
      :open="leaveOpen"
      :title="t('script.shell.outline.leaveTitle')"
      size="sm"
      :dismissible="!leaveSaving"
      :close="!leaveSaving"
      @update:open="(value) => { if (!value) stay() }"
    >
      <p class="text-[13px] leading-6 text-ink-soft">
        {{ t('script.shell.outline.leaveMessage') }}
      </p>
      <Alert v-if="leaveError" tone="error" inline class="mt-4" :message="leaveError" />

      <template #footer>
        <Button variant="ghost" size="sm" :disabled="leaveSaving" @click="stay">
          {{ t('script.shell.outline.stay') }}
        </Button>
        <Button variant="outline" size="sm" :disabled="leaveSaving" @click="discardAndLeave">
          {{ t('script.shell.outline.discard') }}
        </Button>
        <Button variant="primary" size="sm" :disabled="leaveSaving" @click="saveAndLeave">
          <Loader2 v-if="leaveSaving" class="size-3.5 animate-spin" />
          {{ t('script.shell.outline.saveAndLeave') }}
        </Button>
      </template>
    </Modal>
  </div>
</template>
