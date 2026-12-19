<script setup lang="ts">
/**
 * Character list page: portrait cards with appearance and speech-style status, search-free overview
 * and the entry dialog that creates a card and jumps straight to its bio page.
 */

import type { ScriptCharacterDto } from '@shared/types'
import CharacterAvatar from '@renderer/components/characters/CharacterAvatar.vue'
import CharacterDeleteDialog from '@renderer/components/characters/CharacterDeleteDialog.vue'
import CharacterImagePreview from '@renderer/components/characters/CharacterImagePreview.vue'
import Alert from '@renderer/components/ui/Alert.vue'
import Badge from '@renderer/components/ui/Badge.vue'
import Button from '@renderer/components/ui/Button.vue'
import EmptyState from '@renderer/components/ui/EmptyState.vue'
import Field from '@renderer/components/ui/Field.vue'
import Input from '@renderer/components/ui/Input.vue'
import Modal from '@renderer/components/ui/Modal.vue'
import { useScriptCharacters } from '@renderer/composables/useScriptCharacters'
import { useScriptDetail } from '@renderer/composables/useScriptDetail'
import { useToast } from '@renderer/composables/useToast'
import { call } from '@renderer/lib/api'
import { characterSaveError } from '@renderer/lib/character-errors'
import { SCRIPT_ENTITY_NAME_MAX_LENGTH } from '@shared/types'
import { checkScriptLine } from '@shared/utils/script-text'
import { ArrowRight, Loader2, MessageSquareQuote, Trash2, UserPlus, Users } from 'lucide-vue-next'
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRouter } from 'vue-router'

const { t } = useI18n()
const router = useRouter()
const toast = useToast()
const { scriptId, refresh: refreshDetail } = useScriptDetail()
const { characters, loading, error, load, appendCharacter, removeCharacter } = useScriptCharacters(scriptId)

const createOpen = ref(false)
const createName = ref('')
const createTouched = ref(false)
const creating = ref(false)
const createError = ref('')
const createInput = ref<InstanceType<typeof Input> | null>(null)
const previewCharacter = ref<ScriptCharacterDto | null>(null)
const deleteTarget = ref<ScriptCharacterDto | null>(null)

const createCheck = computed(() => checkScriptLine(createName.value, {
  maxLength: SCRIPT_ENTITY_NAME_MAX_LENGTH,
}))

const createNameError = computed(() => {
  if (!createTouched.value || createCheck.value.ok) {
    return ''
  }
  return createCheck.value.reason === 'required'
    ? t('script.shell.characters.nameRequired')
    : t('script.shell.characters.nameTooLong', { max: SCRIPT_ENTITY_NAME_MAX_LENGTH })
})

const createDisplayError = computed(() => createNameError.value || createError.value)

async function openCreate(): Promise<void> {
  createName.value = ''
  createTouched.value = false
  createError.value = ''
  creating.value = false
  createOpen.value = true
  await nextTick()
  createTouched.value = false
  createInput.value?.focus()
}

function openPreview(character: ScriptCharacterDto): void {
  previewCharacter.value = character
}

function closePreview(value: boolean): void {
  if (!value) {
    previewCharacter.value = null
  }
}

function openDelete(character: ScriptCharacterDto): void {
  deleteTarget.value = character
}

function closeDelete(value: boolean): void {
  if (!value) {
    deleteTarget.value = null
  }
}

function handleDeleted(characterId: string): void {
  removeCharacter(characterId)
  void refreshDetail()
}

function closeCreate(): void {
  if (creating.value) {
    return
  }
  createOpen.value = false
  createError.value = ''
}

async function submitCreate(): Promise<void> {
  createTouched.value = true
  if (creating.value || !createCheck.value.ok) {
    return
  }
  creating.value = true
  createError.value = ''
  try {
    const created = await call(window.api.characters.create(scriptId.value, {
      name: createCheck.value.value,
    }))
    appendCharacter(created)
    createOpen.value = false
    void refreshDetail()
    await router.push({
      name: 'workbench-character-bio',
      params: { scriptId: scriptId.value, characterId: created.id },
    })
  }
  catch (cause) {
    createError.value = characterSaveError(cause, {
      required: t('script.shell.characters.nameRequired'),
      tooLong: t('script.shell.characters.nameTooLong', { max: SCRIPT_ENTITY_NAME_MAX_LENGTH }),
      fallback: t('script.shell.characters.createError'),
    })
    toast.show({
      tone: 'error',
      title: createError.value,
    })
  }
  finally {
    creating.value = false
  }
}
</script>

<template>
  <div class="mx-auto flex max-w-5xl flex-col gap-6 px-8 py-8">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div class="min-w-0">
        <div class="flex items-center gap-2.5">
          <span class="h-5 w-1 shrink-0 rounded-full bg-accent" />
          <h1 class="font-display text-[22px] leading-tight font-semibold text-ink">
            {{ t('script.shell.characters.title') }}
          </h1>
          <Badge v-if="characters.length > 0">
            {{ t('script.shell.characters.count', { count: characters.length }) }}
          </Badge>
        </div>
        <p class="mt-2 max-w-2xl text-[12.5px] leading-5 text-muted">
          {{ t('script.shell.characters.description') }}
        </p>
      </div>
      <Button variant="primary" size="sm" @click="openCreate">
        <UserPlus class="size-3.5" :stroke-width="1.8" />
        {{ t('script.shell.characters.new') }}
      </Button>
    </header>

    <div v-if="loading && characters.length === 0" class="py-10 text-center text-[13px] text-muted">
      {{ t('app.common.loading') }}
    </div>

    <Alert v-else-if="error" tone="error" :message="t('script.shell.characters.loadError')">
      <Button variant="outline" size="sm" class="mt-3" @click="load">
        {{ t('script.shell.common.retry') }}
      </Button>
    </Alert>

    <EmptyState
      v-else-if="characters.length === 0"
      :title="t('script.shell.characters.emptyTitle')"
      :description="t('script.shell.characters.emptyDescription')"
    >
      <template #icon>
        <Users class="size-4" :stroke-width="1.8" />
      </template>
      <template #action>
        <Button variant="primary" size="sm" @click="openCreate">
          <UserPlus class="size-3.5" :stroke-width="1.8" />
          {{ t('script.shell.characters.new') }}
        </Button>
      </template>
    </EmptyState>

    <div v-else class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <div
        v-for="character in characters"
        :key="character.id"
        class="group relative flex flex-col rounded-card bg-surface p-5 shadow-soft transition-shadow duration-200 hover:shadow-overlay focus-within:shadow-overlay"
      >
        <RouterLink
          :to="{ name: 'workbench-character-bio', params: { scriptId, characterId: character.id } }"
          :aria-label="t('script.shell.characters.openAriaLabel', { name: character.name })"
          class="absolute inset-0 z-0 rounded-card focus-visible:shadow-field-focus focus-visible:outline-none"
        />
        <div class="pointer-events-none relative z-10 flex flex-1 flex-col">
          <div class="flex items-start gap-3.5">
            <button
              v-if="character.image"
              type="button"
              class="pointer-events-auto shrink-0 cursor-zoom-in rounded-2xl focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
              :aria-label="t('script.shell.characters.image.previewAriaLabel', { name: character.name })"
              @click="openPreview(character)"
            >
              <CharacterAvatar :name="character.name" :image="character.image" size="lg" />
            </button>
            <CharacterAvatar v-else :name="character.name" :image="character.image" size="lg" />
            <div class="min-w-0 flex-1">
              <p class="truncate text-[15px] font-semibold text-ink">
                {{ character.name }}
              </p>
              <p class="mt-1 text-[11.5px] text-muted">
                {{ t('script.shell.characters.appearanceCount', { count: character.appearanceCount }) }}
              </p>
              <p class="mt-2 line-clamp-2 text-[12px] leading-5 text-ink-soft">
                {{ character.description.trim() || t('script.shell.characters.noBio') }}
              </p>
            </div>
            <ArrowRight
              class="mt-0.5 size-4 shrink-0 text-muted transition-[transform,color,opacity] group-hover:translate-x-0.5 group-hover:text-accent-soft-foreground"
              :class="character.dialogueCount === 0 ? 'group-hover:opacity-0 group-focus-within:opacity-0' : ''"
              :stroke-width="1.8"
            />
          </div>

          <div class="mt-4 flex items-center gap-1.5 border-t border-line pt-3 text-[11.5px]">
            <MessageSquareQuote
              class="size-3.5 shrink-0"
              :class="character.speechStyle.trim() ? 'text-accent-soft-foreground' : 'text-muted'"
              :stroke-width="1.8"
            />
            <span :class="character.speechStyle.trim() ? 'text-ink-soft' : 'text-muted'">
              {{
                character.speechStyle.trim()
                  ? t('script.shell.characters.hasSpeechStyle')
                  : t('script.shell.characters.noSpeechStyle')
              }}
            </span>
          </div>
        </div>
        <Button
          v-if="character.dialogueCount === 0"
          variant="ghost"
          size="icon"
          class="pointer-events-auto absolute top-3 right-3 z-20 size-8 text-muted opacity-0 transition-opacity hover:bg-danger-soft hover:text-danger-soft-foreground group-hover:opacity-100 focus-visible:opacity-100 group-focus-within:opacity-100"
          :aria-label="t('script.shell.characters.delete.action')"
          :title="t('script.shell.characters.delete.action')"
          @click="openDelete(character)"
        >
          <Trash2 class="size-4" :stroke-width="1.8" />
        </Button>
      </div>
    </div>

    <Modal
      :open="createOpen"
      :title="t('script.shell.characters.createTitle')"
      :description="t('script.shell.characters.createDescription')"
      size="sm"
      :dismissible="!creating"
      :close="!creating"
      @update:open="(value) => { if (!value) closeCreate() }"
    >
      <div class="flex flex-col gap-3">
        <Field for-id="workbench-character-create-name" :label="t('script.shell.characters.nameLabel')">
          <Input
            id="workbench-character-create-name"
            ref="createInput"
            v-model="createName"
            :maxlength="SCRIPT_ENTITY_NAME_MAX_LENGTH"
            :placeholder="t('script.shell.characters.namePlaceholder')"
            :invalid="Boolean(createNameError)"
            :disabled="creating"
            @keydown.enter.prevent="submitCreate"
          />
        </Field>
        <Alert v-if="createDisplayError" tone="error" inline :message="createDisplayError" />
      </div>

      <template #footer="{ close }">
        <Button variant="ghost" size="sm" :disabled="creating" @click="close">
          {{ t('script.shell.common.cancel') }}
        </Button>
        <Button
          variant="primary"
          size="sm"
          :disabled="creating || Boolean(createNameError)"
          @click="submitCreate"
        >
          <Loader2 v-if="creating" class="size-3.5 animate-spin" />
          {{ creating ? t('script.shell.characters.creating') : t('script.shell.characters.create') }}
        </Button>
      </template>
    </Modal>

    <CharacterImagePreview
      :open="Boolean(previewCharacter)"
      :name="previewCharacter?.name ?? ''"
      :image="previewCharacter?.image ?? ''"
      @update:open="closePreview"
    />

    <CharacterDeleteDialog
      :open="Boolean(deleteTarget)"
      :script-id="scriptId"
      :character-id="deleteTarget?.id ?? ''"
      :character-name="deleteTarget?.name ?? ''"
      @update:open="closeDelete"
      @deleted="handleDeleted"
    />
  </div>
</template>
