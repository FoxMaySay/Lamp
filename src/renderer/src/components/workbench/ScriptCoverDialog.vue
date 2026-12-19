<script setup lang="ts">
/**
 * Script cover editor dialog opened from the project home page.
 *
 * Every text region on the paper cover is editable in place; edits stay in the dialog draft until
 * Save writes the whole cover in one update. Defaults derive from the script when no cover is stored.
 */

import type { ScriptCoverDto } from '@shared/types'
import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import Modal from '@renderer/components/ui/Modal.vue'
import { useScriptDetail } from '@renderer/composables/useScriptDetail'
import { call } from '@renderer/lib/api'
import {
  SCRIPT_COVER_AUTHOR_MAX_LENGTH,
  SCRIPT_COVER_CONTACT_MAX_LENGTH,
  SCRIPT_COVER_DATE_MAX_LENGTH,
  SCRIPT_COVER_DRAFT_MAX_LENGTH,
  SCRIPT_COVER_ROLE_MAX_LENGTH,
  SCRIPT_COVER_TITLE_MAX_LENGTH,
} from '@shared/types'
import { resolveScriptCoverDefaults } from '@shared/utils/script-cover'
import { Loader2 } from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import CoverEditableText from './CoverEditableText.vue'

const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
}>()

const COVER_KEYS = [
  'title',
  'role',
  'author',
  'date',
  'contact',
  'draft',
] as const
const LIMITS: Record<keyof ScriptCoverDto, number> = {
  title: SCRIPT_COVER_TITLE_MAX_LENGTH,
  role: SCRIPT_COVER_ROLE_MAX_LENGTH,
  author: SCRIPT_COVER_AUTHOR_MAX_LENGTH,
  date: SCRIPT_COVER_DATE_MAX_LENGTH,
  contact: SCRIPT_COVER_CONTACT_MAX_LENGTH,
  draft: SCRIPT_COVER_DRAFT_MAX_LENGTH,
}

function emptyCover(): ScriptCoverDto {
  return {
    title: '',
    role: '',
    author: '',
    date: '',
    contact: '',
    draft: '',
  }
}

const { t } = useI18n()
const { detail, scriptId, refresh } = useScriptDetail()

const cover = ref<ScriptCoverDto>(emptyCover())
const baseline = ref<ScriptCoverDto>(emptyCover())
const saving = ref(false)
const saveError = ref('')
const profileAuthor = ref('')
let profileRequest: Promise<void> | null = null

const dirty = computed(() => COVER_KEYS.some(key => cover.value[key] !== baseline.value[key]))

function loadProfileAuthor(): Promise<void> {
  profileRequest ??= call(window.api.profile.get())
    .then((profile) => {
      profileAuthor.value = profile.nickname.trim()
    })
    .catch(() => {})
  return profileRequest
}

function fieldLabel(key: keyof ScriptCoverDto): string {
  return t('script.shell.cover.editFieldAria', {
    field: t(`script.shell.cover.fields.${key}`),
  })
}

function placeholder(key: keyof ScriptCoverDto): string {
  return t(`script.shell.cover.placeholders.${key}`)
}

function setOpen(value: boolean): void {
  if (saving.value) {
    return
  }
  emit('update:open', value)
}

async function save(): Promise<void> {
  if (saving.value || !detail.value) {
    return
  }
  saving.value = true
  saveError.value = ''
  try {
    await call(window.api.scripts.update(scriptId.value, {
      cover: { ...cover.value },
    }))
    await refresh()
    emit('update:open', false)
  }
  catch {
    saveError.value = t('script.shell.cover.saveError')
  }
  finally {
    saving.value = false
  }
}

onMounted(() => {
  void loadProfileAuthor()
})

watch(
  () => props.open,
  async (open) => {
    if (!open || !detail.value) {
      return
    }
    saveError.value = ''
    await loadProfileAuthor()
    if (!props.open || !detail.value) {
      return
    }
    const current = detail.value
    const defaults = resolveScriptCoverDefaults({
      name: current.name,
      createdAt: current.createdAt,
      role: t('script.shell.cover.defaultRole'),
      author: profileAuthor.value || t('script.shell.cover.defaultAuthor'),
    })
    const initial = current.cover ?? defaults
    cover.value = { ...initial }
    baseline.value = { ...initial }
  },
)
</script>

<template>
  <Modal
    :open="open"
    :title="t('script.shell.cover.title')"
    :description="t('script.shell.cover.description')"
    size="lg"
    :dismissible="!saving"
    :close="!saving"
    @update:open="setOpen"
  >
    <div class="flex flex-col items-center gap-4">
      <Alert v-if="saveError" tone="error" inline :message="saveError" class="w-full" />

      <div class="flex aspect-[210/297] h-[min(640px,calc(100vh-14rem))] min-h-[360px] w-auto max-w-full shrink-0 flex-col rounded-sm border border-line bg-surface px-[7%] pt-[9%] pb-[4.5%] shadow-soft">
        <div class="flex flex-1 flex-col items-center justify-center gap-6 pb-2 text-center">
          <div class="flex max-w-full justify-center">
            <CoverEditableText
              v-model="cover.title"
              :label="fieldLabel('title')"
              :placeholder="placeholder('title')"
              :maxlength="LIMITS.title"
              min-width="110px"
              text-class="font-sans text-[19px] leading-tight font-semibold tracking-tight text-ink"
              align="center"
              :disabled="saving"
            />
          </div>

          <div class="flex flex-col items-center gap-1">
            <CoverEditableText
              v-model="cover.role"
              :label="fieldLabel('role')"
              :placeholder="placeholder('role')"
              :maxlength="LIMITS.role"
              min-width="40px"
              pad-class="px-0.5 py-0.5"
              text-class="text-[10.5px] leading-none tracking-[0.04em] text-ink/75"
              align="center"
              :disabled="saving"
            />
            <CoverEditableText
              v-model="cover.author"
              :label="fieldLabel('author')"
              :placeholder="placeholder('author')"
              :maxlength="LIMITS.author"
              min-width="80px"
              text-class="font-serif text-[14.5px] leading-tight text-ink"
              align="center"
              :disabled="saving"
            />
          </div>
        </div>

        <div class="flex flex-col gap-2">
          <CoverEditableText
            v-model="cover.date"
            :label="fieldLabel('date')"
            :placeholder="placeholder('date')"
            :maxlength="LIMITS.date"
            min-width="112px"
            text-class="font-serif text-[10.5px] italic leading-snug tracking-[0.03em] text-muted"
            align="left"
            :disabled="saving"
          />
          <div class="flex items-baseline justify-between gap-2">
            <CoverEditableText
              v-model="cover.contact"
              class="min-w-0"
              :label="fieldLabel('contact')"
              :placeholder="placeholder('contact')"
              :maxlength="LIMITS.contact"
              min-width="148px"
              text-class="font-serif text-[10.5px] italic leading-snug text-ink/75"
              align="left"
              :disabled="saving"
            />
            <CoverEditableText
              v-model="cover.draft"
              :label="fieldLabel('draft')"
              :placeholder="placeholder('draft')"
              :maxlength="LIMITS.draft"
              min-width="100px"
              text-class="font-serif text-[10px] italic leading-snug tracking-[0.02em] text-muted"
              align="right"
              :disabled="saving"
            />
          </div>
        </div>
      </div>
    </div>

    <template #footer="{ close }">
      <Button variant="ghost" size="sm" :disabled="saving" @click="close">
        {{ t('script.shell.common.cancel') }}
      </Button>
      <Button
        variant="primary"
        size="sm"
        :disabled="saving || !dirty"
        @click="save"
      >
        <Loader2 v-if="saving" class="size-3.5 animate-spin" />
        {{ t('script.shell.common.save') }}
      </Button>
    </template>
  </Modal>
</template>
