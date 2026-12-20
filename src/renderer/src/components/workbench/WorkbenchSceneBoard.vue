<script setup lang="ts">
/**
 * Scene board in the workbench sidebar: add scenes, jump into the writing page and rename a scene
 * inline on hover.
 *
 * Rows link to the writing page with `?scene=` so the selected scene survives navigation; renames
 * validate against the shared line rule before hitting the scene update IPC.
 */

import type { ScriptSceneSummaryDto } from '@shared/types'
import Input from '@renderer/components/ui/Input.vue'
import SceneEditDialog from '@renderer/components/workbench/SceneEditDialog.vue'
import { useScriptDetail } from '@renderer/composables/useScriptDetail'
import { useScriptLocations } from '@renderer/composables/useScriptLocations'
import { useToast } from '@renderer/composables/useToast'
import { ApiError, call } from '@renderer/lib/api'
import { SCRIPT_SCENE_TITLE_MAX_LENGTH } from '@shared/types'
import { checkScriptLine } from '@shared/utils/script-text'
import { Pencil, Plus } from 'lucide-vue-next'
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const toast = useToast()
const { detail, scriptId, refresh } = useScriptDetail()
const { locations } = useScriptLocations(scriptId)

const dialogOpen = ref(false)
const dialogBusy = ref(false)
const dialogError = ref('')
const createTitle = ref('')
const editingId = ref<string | null>(null)
const draft = ref('')
const saving = ref(false)
const error = ref('')
const renameInput = ref<InstanceType<typeof Input> | null>(null)

const scenes = computed(() => detail.value?.scenes ?? [])
const locationNames = computed(() => locations.value.map(location => location.name))

const currentSceneId = computed(() => {
  if (route.name !== 'workbench-write') {
    return null
  }
  const value = route.query.scene
  return typeof value === 'string'
    ? value
    : null
})

function sceneLink(sceneId: string) {
  return {
    name: 'workbench-write',
    params: { scriptId: scriptId.value },
    query: { scene: sceneId },
  }
}

function indexLabel(index: number): string {
  return String(index + 1).padStart(2, '0')
}

// New scenes on the board are named after the script, e.g. "让子弹飞第01场次".
function defaultBoardSceneTitle(number: number): string {
  const name = detail.value?.name.trim() ?? ''
  const ordinal = `第${String(number).padStart(2, '0')}场次`
  const title = name
    ? `${name}${ordinal}`
    : ordinal
  return title.slice(0, SCRIPT_SCENE_TITLE_MAX_LENGTH)
}

function openCreate(): void {
  if (dialogBusy.value) {
    return
  }
  createTitle.value = defaultBoardSceneTitle(scenes.value.length + 1)
  dialogError.value = ''
  dialogOpen.value = true
}

function closeCreate(): void {
  if (dialogBusy.value) {
    return
  }
  dialogOpen.value = false
  dialogError.value = ''
}

async function submitCreate(payload: { title: string, location: string }): Promise<void> {
  if (dialogBusy.value) {
    return
  }
  dialogBusy.value = true
  dialogError.value = ''
  try {
    const scene = await call(window.api.scenes.create(scriptId.value, {
      title: payload.title,
      location: payload.location,
    }))
    await refresh()
    dialogOpen.value = false
    toast.show({
      tone: 'success',
      title: t('script.shell.write.createToast'),
    })
    await router.push(sceneLink(scene.id))
  }
  catch {
    dialogError.value = t('script.editor.sceneBoard.createFailed')
    toast.show({
      tone: 'error',
      title: t('script.editor.sceneBoard.createFailed'),
    })
  }
  finally {
    dialogBusy.value = false
  }
}

async function startRename(scene: ScriptSceneSummaryDto): Promise<void> {
  if (saving.value) {
    return
  }
  editingId.value = scene.id
  draft.value = scene.title
  error.value = ''
  await nextTick()
  renameInput.value?.focus()
}

function cancelRename(): void {
  if (saving.value) {
    return
  }
  editingId.value = null
  draft.value = ''
  error.value = ''
}

function validateDraft(): string | null {
  const checked = checkScriptLine(draft.value, { maxLength: SCRIPT_SCENE_TITLE_MAX_LENGTH })
  if (checked.ok) {
    return null
  }
  return checked.reason === 'required'
    ? t('script.editor.sceneBoard.titleRequired')
    : t('script.editor.sceneBoard.titleTooLong')
}

async function submitRename(): Promise<void> {
  const id = editingId.value
  if (!id || saving.value) {
    return
  }
  const invalid = validateDraft()
  if (invalid) {
    error.value = invalid
    return
  }
  const checked = checkScriptLine(draft.value, { maxLength: SCRIPT_SCENE_TITLE_MAX_LENGTH })
  if (!checked.ok) {
    return
  }
  const current = scenes.value.find(scene => scene.id === id)
  if (current && checked.value === current.title) {
    cancelRename()
    return
  }

  saving.value = true
  error.value = ''
  try {
    await call(window.api.scenes.update(scriptId.value, id, { title: checked.value }))
    await refresh()
    editingId.value = null
    draft.value = ''
  }
  catch (cause) {
    if (cause instanceof ApiError && cause.name === 'SCRIPT_TEXT_REQUIRED') {
      error.value = t('script.editor.sceneBoard.titleRequired')
    }
    else if (cause instanceof ApiError && cause.name === 'SCRIPT_TEXT_TOO_LONG') {
      error.value = t('script.editor.sceneBoard.titleTooLong')
    }
    else {
      error.value = t('script.editor.sceneBoard.renameFailed')
    }
  }
  finally {
    saving.value = false
  }
}

function onRenameBlur(): void {
  if (saving.value || !editingId.value) {
    return
  }
  const invalid = validateDraft()
  if (invalid) {
    error.value = invalid
    return
  }
  void submitRename()
}
</script>

<template>
  <section class="mt-5 border-t border-line pt-4">
    <div class="mb-2 flex items-center justify-between px-1.5">
      <p class="text-[10.5px] font-medium tracking-[0.12em] text-muted uppercase">
        {{ t('script.editor.sceneBoard.title') }}
      </p>
      <button
        type="button"
        class="grid size-6 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-fill hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
        :disabled="dialogBusy"
        :title="t('script.editor.sceneBoard.addScene')"
        :aria-label="t('script.editor.sceneBoard.addScene')"
        @click="openCreate"
      >
        <Plus class="size-3.5" :stroke-width="1.8" />
      </button>
    </div>

    <div v-if="scenes.length === 0" class="px-1.5 py-2">
      <p class="text-[11.5px] text-muted">
        {{ t('script.editor.sceneBoard.empty') }}
      </p>
      <button
        type="button"
        class="mt-1.5 cursor-pointer text-[12px] font-medium text-accent-soft-foreground hover:underline disabled:cursor-not-allowed disabled:opacity-50"
        :disabled="dialogBusy"
        @click="openCreate"
      >
        {{ t('script.editor.sceneBoard.createFirst') }}
      </button>
    </div>

    <nav v-else class="flex flex-col gap-0.5" :aria-label="t('script.editor.sceneBoard.title')">
      <div
        v-for="(scene, index) in scenes"
        :key="scene.id"
        class="group flex items-center gap-1 rounded-lg pr-1 transition-colors"
        :class="currentSceneId === scene.id
          ? 'bg-accent-soft'
          : 'hover:bg-fill'"
      >
        <template v-if="editingId === scene.id">
          <div class="min-w-0 flex-1 px-1.5 py-1">
            <Input
              ref="renameInput"
              v-model="draft"
              :maxlength="SCRIPT_SCENE_TITLE_MAX_LENGTH"
              :disabled="saving"
              :invalid="Boolean(error)"
              :aria-label="t('script.editor.sceneBoard.nameAriaLabel')"
              class="h-7 rounded-md px-2 text-[12px]"
              @keydown.enter.prevent="submitRename"
              @keydown.esc.prevent="cancelRename"
              @blur="onRenameBlur"
            />
            <p v-if="error" role="alert" class="mt-1 text-[10.5px] leading-4 text-danger">
              {{ error }}
            </p>
          </div>
        </template>

        <template v-else>
          <RouterLink
            :to="sceneLink(scene.id)"
            class="flex min-w-0 flex-1 items-start gap-2 px-2 py-1.5"
            :aria-current="currentSceneId === scene.id ? 'page' : undefined"
          >
            <span class="mt-px w-4 shrink-0 font-mono text-[10.5px] text-muted">
              {{ indexLabel(index) }}
            </span>
            <span class="min-w-0 flex-1">
              <span
                class="block truncate text-[12.5px] font-medium"
                :class="currentSceneId === scene.id ? 'text-accent-soft-foreground' : 'text-ink'"
              >
                {{ scene.title }}
              </span>
              <span v-if="scene.location" class="block truncate text-[11px] text-muted">
                {{ scene.location }}
              </span>
            </span>
          </RouterLink>
          <button
            type="button"
            class="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-muted opacity-0 transition-opacity group-hover:opacity-100 hover:bg-fill hover:text-ink focus-visible:opacity-100"
            :title="t('script.editor.sceneBoard.renameTitle')"
            :aria-label="t('script.editor.sceneBoard.renameAriaLabel', { title: scene.title })"
            @click="startRename(scene)"
          >
            <Pencil class="size-3" :stroke-width="1.8" />
          </button>
        </template>
      </div>
    </nav>
  </section>

  <SceneEditDialog
    :open="dialogOpen"
    mode="create"
    :initial-title="createTitle"
    initial-location=""
    :locations="locationNames"
    :loading="dialogBusy"
    :error="dialogError"
    @update:open="(value) => { if (!value) closeCreate() }"
    @submit="submitCreate"
  />
</template>
