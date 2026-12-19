<script setup lang="ts">
/**
 * Character detail shell: portrait header, routed tab navigation and deletion confirmation.
 *
 * Tabs are RouterLink navigation rather than reka-ui tab state because each section has its own URL;
 * the bio and voice panels stay mounted for the same character so half-written drafts survive tab
 * switches. Portrait uploads are optional and saved immediately.
 */

import type { ScriptCharacterDto, ScriptCharacterLinkedSceneDto } from '@shared/types'
import CharacterAppearancesPanel from '@renderer/components/characters/CharacterAppearancesPanel.vue'
import CharacterAvatar from '@renderer/components/characters/CharacterAvatar.vue'
import CharacterBioPanel from '@renderer/components/characters/CharacterBioPanel.vue'
import CharacterRelationsPanel from '@renderer/components/characters/CharacterRelationsPanel.vue'
import CharacterVoicePanel from '@renderer/components/characters/CharacterVoicePanel.vue'
import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import Card from '@renderer/components/ui/Card.vue'
import ConfirmDialog from '@renderer/components/ui/ConfirmDialog.vue'
import EmptyState from '@renderer/components/ui/EmptyState.vue'
import { useScriptCharacters } from '@renderer/composables/useScriptCharacters'
import { useScriptDetail } from '@renderer/composables/useScriptDetail'
import { useToast } from '@renderer/composables/useToast'
import { call } from '@renderer/lib/api'
import { CharacterImageError, prepareCharacterImage } from '@renderer/lib/character-image'
import { CHARACTER_TABS, characterTabForRouteName } from '@renderer/lib/character-tabs'
import { ArrowLeft, ImagePlus, Loader2, Trash2, UserRound } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const toast = useToast()
const { scriptId, refresh: refreshDetail } = useScriptDetail()
const {
  characters,
  relations,
  loading,
  error,
  load,
  replaceCharacter,
  removeCharacter,
  upsertRelation,
  removeRelation,
} = useScriptCharacters(scriptId)

function routeParam(value: string | string[] | undefined): string {
  return Array.isArray(value)
    ? (value[0] ?? '')
    : (value ?? '')
}

const characterId = computed(() => routeParam(route.params.characterId))
const activeTab = computed(() => characterTabForRouteName(route.name))
const character = computed<ScriptCharacterDto | null>(() =>
  characters.value.find(item => item.id === characterId.value) ?? null,
)

const imageInput = ref<HTMLInputElement | null>(null)
const imageBusy = ref(false)

function imageErrorKey(code: CharacterImageError['code']): string {
  switch (code) {
    case 'invalid-type':
      return 'script.shell.characters.image.invalidType'
    case 'source-too-large':
      return 'script.shell.characters.image.tooLarge'
    case 'encoded-too-large':
      return 'script.shell.characters.image.tooHeavy'
    default:
      return 'script.shell.characters.image.encodeFailed'
  }
}

function pickImage(): void {
  if (!imageBusy.value) {
    imageInput.value?.click()
  }
}

async function saveImage(image: string, successKey: string): Promise<void> {
  imageBusy.value = true
  try {
    const saved = await call(window.api.characters.update(scriptId.value, characterId.value, { image }))
    replaceCharacter(saved)
    toast.show({
      tone: 'success',
      title: t(successKey),
    })
    void refreshDetail()
  }
  catch {
    toast.show({
      tone: 'error',
      title: t('script.shell.characters.image.saveError'),
    })
  }
  finally {
    imageBusy.value = false
  }
}

async function onImageSelected(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || imageBusy.value) {
    return
  }
  imageBusy.value = true
  try {
    const prepared = await prepareCharacterImage(file)
    imageBusy.value = false
    await saveImage(prepared, 'script.shell.characters.image.updated')
  }
  catch (cause) {
    imageBusy.value = false
    const key = cause instanceof CharacterImageError
      ? imageErrorKey(cause.code)
      : 'script.shell.characters.image.encodeFailed'
    toast.show({
      tone: 'error',
      title: t(key),
    })
  }
}

async function removeImage(): Promise<void> {
  if (!imageBusy.value) {
    await saveImage('', 'script.shell.characters.image.removed')
  }
}

function handleCharacterUpdated(saved: ScriptCharacterDto): void {
  replaceCharacter(saved)
  void refreshDetail()
}

const deleteOpen = ref(false)
const deleteBusy = ref(false)
const deleteError = ref('')
const linkedScenes = ref<ScriptCharacterLinkedSceneDto[]>([])
const previewLoading = ref(false)
const previewError = ref(false)

async function openDelete(): Promise<void> {
  deleteError.value = ''
  deleteOpen.value = true
  linkedScenes.value = []
  previewError.value = false
  previewLoading.value = true
  try {
    linkedScenes.value = await call(window.api.characters.linkedScenes(scriptId.value, characterId.value))
  }
  catch {
    previewError.value = true
  }
  finally {
    previewLoading.value = false
  }
}

function closeDelete(): void {
  if (deleteBusy.value) {
    return
  }
  deleteOpen.value = false
  deleteError.value = ''
}

async function confirmDelete(): Promise<void> {
  if (!character.value || deleteBusy.value) {
    return
  }
  deleteBusy.value = true
  deleteError.value = ''
  try {
    await call(window.api.characters.remove(scriptId.value, character.value.id))
    removeCharacter(character.value.id)
    deleteOpen.value = false
    toast.show({
      tone: 'success',
      title: t('script.shell.characters.delete.deleted'),
    })
    void refreshDetail()
    await router.push({
      name: 'workbench-characters',
      params: { scriptId: scriptId.value },
    })
  }
  catch {
    deleteError.value = t('script.shell.characters.delete.error')
  }
  finally {
    deleteBusy.value = false
  }
}
</script>

<template>
  <div class="mx-auto flex max-w-4xl flex-col gap-6 px-8 py-8">
    <RouterLink
      :to="{ name: 'workbench-characters', params: { scriptId } }"
      class="inline-flex w-fit items-center gap-1.5 rounded-md px-1 py-0.5 text-[12.5px] text-muted transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
    >
      <ArrowLeft class="size-3.5" :stroke-width="1.8" />
      {{ t('script.shell.characters.backToList') }}
    </RouterLink>

    <div v-if="loading && !character" class="py-10 text-center text-[13px] text-muted">
      {{ t('app.common.loading') }}
    </div>

    <Alert v-else-if="error" tone="error" :message="t('script.shell.characters.loadError')">
      <Button variant="outline" size="sm" class="mt-3" @click="load">
        {{ t('script.shell.common.retry') }}
      </Button>
    </Alert>

    <EmptyState
      v-else-if="!character"
      :title="t('script.shell.characters.bio.missingTitle')"
      :description="t('script.shell.characters.bio.missingDescription')"
    >
      <template #icon>
        <UserRound class="size-4" :stroke-width="1.8" />
      </template>
      <template #action>
        <Button variant="primary" size="sm" @click="router.push({ name: 'workbench-characters', params: { scriptId } })">
          {{ t('script.shell.characters.backToList') }}
        </Button>
      </template>
    </EmptyState>

    <template v-else>
      <Card class="flex flex-col gap-5 sm:flex-row sm:items-start">
        <CharacterAvatar :name="character.name" :image="character.image" size="xl" />
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2.5">
            <span class="h-5 w-1 shrink-0 rounded-full bg-accent" />
            <h1 class="font-display text-[22px] leading-tight font-semibold text-ink">
              {{ character.name }}
            </h1>
          </div>
          <p class="mt-2 text-[12px] text-muted">
            {{ t('script.shell.characters.appearanceCount', { count: character.appearanceCount }) }}
          </p>
          <div class="mt-3 flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" :disabled="imageBusy" @click="pickImage">
              <Loader2 v-if="imageBusy" class="size-3.5 animate-spin" />
              <ImagePlus v-else class="size-3.5" :stroke-width="1.8" />
              {{
                character.image
                  ? t('script.shell.characters.image.replace')
                  : t('script.shell.characters.image.upload')
              }}
            </Button>
            <Button
              v-if="character.image"
              variant="ghost"
              size="sm"
              :disabled="imageBusy"
              @click="removeImage"
            >
              <Trash2 class="size-3.5" :stroke-width="1.8" />
              {{ t('script.shell.characters.image.remove') }}
            </Button>
          </div>
          <p class="mt-2 text-[11.5px] leading-5 text-muted">
            {{ t('script.shell.characters.image.hint') }}
          </p>
          <input
            ref="imageInput"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            class="hidden"
            @change="onImageSelected"
          >
        </div>
      </Card>

      <nav
        class="flex items-center gap-1 overflow-x-auto border-b border-line"
        :aria-label="t('script.shell.characters.tabs.ariaLabel')"
      >
        <RouterLink
          v-for="tab in CHARACTER_TABS"
          :key="tab.key"
          :to="{ name: tab.routeName, params: { scriptId, characterId: character.id } }"
          class="-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-[13px] font-medium transition-colors"
          :class="activeTab === tab.key
            ? 'border-accent text-ink'
            : 'border-transparent text-muted hover:text-ink'"
          :aria-current="activeTab === tab.key ? 'page' : undefined"
        >
          {{ t(tab.labelKey) }}
        </RouterLink>
      </nav>

      <CharacterBioPanel
        v-show="activeTab === 'bio'"
        :key="`bio-${character.id}`"
        :script-id="scriptId"
        :character="character"
        @updated="handleCharacterUpdated"
        @delete="openDelete"
      />

      <CharacterVoicePanel
        v-show="activeTab === 'voice'"
        :key="`voice-${character.id}`"
        :script-id="scriptId"
        :character="character"
        @updated="handleCharacterUpdated"
      />

      <CharacterRelationsPanel
        v-if="activeTab === 'relations'"
        :key="`relations-${character.id}`"
        :script-id="scriptId"
        :character="character"
        :characters="characters"
        :relations="relations"
        @upsert="upsertRelation"
        @remove="removeRelation"
      />

      <CharacterAppearancesPanel
        v-if="activeTab === 'scenes'"
        :key="`scenes-${character.id}`"
        :script-id="scriptId"
        :character-id="character.id"
      />
    </template>

    <ConfirmDialog
      :open="deleteOpen"
      :title="t('script.shell.characters.delete.title')"
      :message="t('script.shell.characters.delete.message', { name: character?.name ?? '' })"
      :confirm-text="t('script.shell.characters.delete.confirm')"
      :loading="deleteBusy"
      :error="deleteError"
      @update:open="(value) => { if (!value) closeDelete() }"
      @confirm="confirmDelete"
    >
      <div class="mt-3 rounded-xl bg-surface-2 px-3 py-2.5">
        <p v-if="previewLoading" class="text-[12px] text-muted">
          {{ t('script.shell.characters.delete.previewLoading') }}
        </p>
        <p v-else-if="previewError" class="text-[12px] text-muted">
          {{ t('script.shell.characters.delete.linkedLoadError') }}
        </p>
        <template v-else-if="linkedScenes.length > 0">
          <p class="text-[11.5px] font-medium text-ink-soft">
            {{ t('script.shell.characters.delete.linkedTitle', { count: linkedScenes.length }) }}
          </p>
          <ul class="mt-1.5 max-h-40 space-y-1 overflow-y-auto">
            <li v-for="scene in linkedScenes" :key="scene.id" class="truncate text-[12px] text-ink-soft">
              {{ scene.title }}
            </li>
          </ul>
        </template>
        <p v-else class="text-[12px] text-muted">
          {{ t('script.shell.characters.delete.noLinked') }}
        </p>
      </div>
    </ConfirmDialog>
  </div>
</template>
