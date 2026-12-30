<script setup lang="ts">
/**
 * Local author profile pane: avatar card on top, read-only info rows or edit fields below.
 *
 * The avatar is cropped to a 256px square image/jpeg data URL in the renderer and stored in the
 * local SQLite profile row; nothing leaves the device.
 */

import type { ProfileGenre } from '@shared/types'
import Button from '@renderer/components/ui/Button.vue'
import Field from '@renderer/components/ui/Field.vue'
import Input from '@renderer/components/ui/Input.vue'
import Select from '@renderer/components/ui/Select.vue'
import Textarea from '@renderer/components/ui/Textarea.vue'
import { useSettingsProfile } from '@renderer/composables/useSettingsProfile'
import { useToast } from '@renderer/composables/useToast'
import {
  isProfileGenre,
  PROFILE_NICKNAME_MAX_LENGTH,
  PROFILE_SIGNATURE_MAX_LENGTH,
} from '@shared/types'
import {
  Clapperboard,
  Clock,
  Feather,
  ImagePlus,
  Loader2,
  Pencil,
  UserRound,
} from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import SettingsListRow from './SettingsListRow.vue'
import SettingsSectionCard from './SettingsSectionCard.vue'

const AVATAR_SIZE = 256
const AVATAR_MAX_SOURCE_BYTES = 5 * 1024 * 1024

const { t, locale } = useI18n()
const toast = useToast()
const { profile, loading, saving, error, load, save } = useSettingsProfile()

const editing = ref(false)
const draftNickname = ref('')
const draftSignature = ref('')
const draftGenre = ref<ProfileGenre>('short_drama')
const draftAvatar = ref('')
const fileInput = ref<HTMLInputElement | null>(null)

onMounted(() => {
  void load()
})

const genreOptions = computed(() => [
  {
    value: 'short_drama',
    label: t('app.settings.profile.genres.short_drama'),
  },
  {
    value: 'suspense',
    label: t('app.settings.profile.genres.suspense'),
  },
  {
    value: 'romance',
    label: t('app.settings.profile.genres.romance'),
  },
  {
    value: 'costume',
    label: t('app.settings.profile.genres.costume'),
  },
  {
    value: 'scifi',
    label: t('app.settings.profile.genres.scifi'),
  },
  {
    value: 'comedy',
    label: t('app.settings.profile.genres.comedy'),
  },
  {
    value: 'literary',
    label: t('app.settings.profile.genres.literary'),
  },
  {
    value: 'other',
    label: t('app.settings.profile.genres.other'),
  },
])

const genreModel = computed({
  get: () => draftGenre.value as string,
  set: (value: string | undefined) => {
    if (isProfileGenre(value)) {
      draftGenre.value = value
    }
  },
})

const genreLabel = computed(() =>
  genreOptions.value.find(option => option.value === (profile.value?.genre ?? 'short_drama'))?.label ?? '',
)

const displayNickname = computed(() =>
  profile.value?.nickname || t('app.settings.profile.placeholders.nickname'),
)

const displaySignature = computed(() =>
  profile.value?.signature || t('app.settings.profile.placeholders.signature'),
)

const avatarSrc = computed(() => (editing.value
  ? draftAvatar.value
  : profile.value?.avatar ?? ''))

const monogram = computed(() => {
  const source = editing.value
    ? draftNickname.value
    : profile.value?.nickname ?? ''
  const fallback = t('app.settings.profile.placeholders.nickname')
  return Array.from((source.trim() || fallback).slice(0, 1))[0] ?? ''
})

const updatedLabel = computed(() => {
  const value = profile.value?.updatedAt
  if (!value) {
    return '—'
  }
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) {
    return '—'
  }
  return new Intl.DateTimeFormat(locale.value, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed)
})

const trimmedNickname = computed(() => draftNickname.value.trim())
const trimmedSignature = computed(() => draftSignature.value.trim())

const nicknameError = computed(() => {
  if (!editing.value) {
    return ''
  }
  if (!trimmedNickname.value) {
    return t('app.settings.profile.validation.nicknameRequired')
  }
  return ''
})

const signatureError = computed(() => {
  if (!editing.value) {
    return ''
  }
  return trimmedSignature.value.length > PROFILE_SIGNATURE_MAX_LENGTH
    ? t('app.settings.profile.validation.signatureTooLong')
    : ''
})

const canSave = computed(() => {
  const nickname = trimmedNickname.value
  const signature = trimmedSignature.value
  return Boolean(nickname)
    && nickname.length <= PROFILE_NICKNAME_MAX_LENGTH
    && signature.length <= PROFILE_SIGNATURE_MAX_LENGTH
})

function startEdit(): void {
  const current = profile.value
  draftNickname.value = current?.nickname ?? ''
  draftSignature.value = current?.signature ?? ''
  draftGenre.value = current?.genre ?? 'short_drama'
  draftAvatar.value = current?.avatar ?? ''
  editing.value = true
}

function cancelEdit(): void {
  editing.value = false
}

function pickAvatar(): void {
  fileInput.value?.click()
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('read failed'))
    reader.readAsDataURL(file)
  })
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('decode failed'))
    image.src = src
  })
}

async function cropToSquareJpeg(source: string): Promise<string> {
  const image = await loadImage(source)
  const side = Math.min(image.naturalWidth, image.naturalHeight)
  if (!side) {
    throw new Error('empty image')
  }
  const canvas = document.createElement('canvas')
  canvas.width = AVATAR_SIZE
  canvas.height = AVATAR_SIZE
  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('canvas unavailable')
  }
  context.drawImage(
    image,
    (image.naturalWidth - side) / 2,
    (image.naturalHeight - side) / 2,
    side,
    side,
    0,
    0,
    AVATAR_SIZE,
    AVATAR_SIZE,
  )
  return canvas.toDataURL('image/jpeg', 0.86)
}

async function onAvatarSelected(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) {
    return
  }
  if (!/^image\/(?:png|jpeg|webp)$/u.test(file.type) || file.size > AVATAR_MAX_SOURCE_BYTES) {
    toast.show({
      tone: 'error',
      title: t('app.settings.profile.avatar.invalid'),
    })
    return
  }
  try {
    const source = await readFileAsDataUrl(file)
    const cropped = await cropToSquareJpeg(source)
    if (!editing.value) {
      startEdit()
    }
    draftAvatar.value = cropped
  }
  catch {
    toast.show({
      tone: 'error',
      title: t('app.settings.profile.avatar.invalid'),
    })
  }
}

async function submit(): Promise<void> {
  if (!canSave.value || saving.value) {
    return
  }
  try {
    await save({
      nickname: trimmedNickname.value,
      signature: trimmedSignature.value,
      genre: draftGenre.value,
      avatar: draftAvatar.value,
    })
    editing.value = false
    toast.show({
      tone: 'success',
      title: t('app.settings.profile.saved'),
    })
  }
  catch (cause) {
    toast.show({
      tone: 'error',
      title: t('app.settings.profile.saveFailed'),
      description: cause instanceof Error
        ? cause.message
        : String(cause),
    })
  }
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <div
      class="flex flex-col items-center gap-3 rounded-card border border-line bg-surface px-5 py-6 text-center shadow-soft"
    >
      <button
        type="button"
        class="grid size-[88px] cursor-pointer place-items-center overflow-hidden rounded-full border border-line bg-accent-soft text-[28px] font-semibold text-accent-soft-foreground transition-opacity hover:opacity-90"
        :aria-label="t('app.settings.profile.avatar.change')"
        @click="pickAvatar"
      >
        <img v-if="avatarSrc" :src="avatarSrc" alt="" class="size-full object-cover">
        <span v-else>{{ monogram }}</span>
      </button>
      <button
        type="button"
        class="inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-semibold text-ink transition-colors hover:text-accent-soft-foreground"
        @click="pickAvatar"
      >
        <ImagePlus class="size-3.5" :stroke-width="1.8" />
        {{ t('app.settings.profile.avatar.change') }}
      </button>
      <p class="rounded-lg bg-accent-soft px-3 py-1 text-[11.5px] text-accent-soft-foreground">
        {{ t('app.settings.profile.avatar.hint') }}
      </p>
      <input
        ref="fileInput"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        class="hidden"
        @change="onAvatarSelected"
      >
    </div>

    <template v-if="editing">
      <SettingsSectionCard :title="t('app.settings.profile.title')">
        <div class="flex flex-col gap-4 p-4">
          <Field
            id="profile-nickname"
            :label="t('app.settings.profile.fields.nickname')"
            :hint="nicknameError || `${trimmedNickname.length}/${PROFILE_NICKNAME_MAX_LENGTH}`"
          >
            <Input
              id="profile-nickname"
              v-model="draftNickname"
              :maxlength="PROFILE_NICKNAME_MAX_LENGTH"
              :placeholder="t('app.settings.profile.fields.nicknamePlaceholder')"
              :invalid="Boolean(nicknameError)"
            />
          </Field>
          <Field :label="t('app.settings.profile.fields.genre')">
            <Select
              v-model="genreModel"
              :options="genreOptions"
              :aria-label="t('app.settings.profile.fields.genre')"
            />
          </Field>
          <Field
            id="profile-signature"
            :label="t('app.settings.profile.fields.signature')"
            :hint="signatureError || `${trimmedSignature.length}/${PROFILE_SIGNATURE_MAX_LENGTH}`"
          >
            <Textarea
              id="profile-signature"
              v-model="draftSignature"
              :rows="3"
              :maxlength="PROFILE_SIGNATURE_MAX_LENGTH"
              :placeholder="t('app.settings.profile.fields.signaturePlaceholder')"
            />
          </Field>
        </div>
      </SettingsSectionCard>

      <div class="flex items-center justify-end gap-2">
        <Button variant="outline" size="sm" :disabled="saving" @click="cancelEdit">
          {{ t('app.common.cancel') }}
        </Button>
        <Button variant="primary" size="sm" :disabled="!canSave || saving" @click="submit">
          <Loader2 v-if="saving" class="size-3.5 animate-spin" />
          {{ t('app.settings.profile.actions.save') }}
        </Button>
      </div>
    </template>

    <template v-else>
      <SettingsSectionCard :title="t('app.settings.profile.title')">
        <SettingsListRow
          :icon="UserRound"
          :title="t('app.settings.profile.fields.nickname')"
          :value="displayNickname"
          show-divider
        />
        <SettingsListRow
          :icon="Clapperboard"
          :title="t('app.settings.profile.fields.genre')"
          :value="genreLabel"
          show-divider
        />
        <SettingsListRow
          :icon="Feather"
          :title="t('app.settings.profile.fields.signature')"
          :value="displaySignature"
          show-divider
        />
        <SettingsListRow
          :icon="Clock"
          :title="t('app.settings.profile.fields.updatedAt')"
          :value="updatedLabel"
        />
      </SettingsSectionCard>

      <div class="flex justify-end">
        <Button variant="primary" size="sm" :disabled="loading" @click="startEdit">
          <Pencil class="size-3.5" :stroke-width="1.8" />
          {{ t('app.settings.profile.actions.edit') }}
        </Button>
      </div>
    </template>

    <p v-if="error" class="px-1 text-[12px] text-danger">
      {{ error }}
    </p>
  </div>
</template>
