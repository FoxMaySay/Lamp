<script setup lang="ts">
/**
 * Scene management page: expandable rows with cast summaries, rename dialog, full-permutation
 * reordering and confirmed deletion.
 *
 * Scene summaries come from the shared detail query; expanding a row lazily loads the scene blocks
 * and character cards to compute its cast with the same rule the roster uses.
 */

import type { ScriptCharacterRosterEntry, ScriptSceneSummaryDto } from '@shared/types'
import Button from '@renderer/components/ui/Button.vue'
import Card from '@renderer/components/ui/Card.vue'
import ConfirmDialog from '@renderer/components/ui/ConfirmDialog.vue'
import EmptyState from '@renderer/components/ui/EmptyState.vue'
import IconButton from '@renderer/components/ui/IconButton.vue'
import SceneEditDialog from '@renderer/components/workbench/SceneEditDialog.vue'
import WorkbenchPageHeader from '@renderer/components/workbench/WorkbenchPageHeader.vue'
import { useScriptDetail } from '@renderer/composables/useScriptDetail'
import { useScriptLocations } from '@renderer/composables/useScriptLocations'
import { useToast } from '@renderer/composables/useToast'
import { ApiError, call } from '@renderer/lib/api'
import { summarizeScriptSceneCast } from '@shared/utils/script-cast'
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Pencil,
  PenLine,
  Plus,
  Trash2,
  UserRound,
} from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

interface CastState {
  loading: boolean
  error: boolean
  entries: ScriptCharacterRosterEntry[]
}

const { t, locale } = useI18n()
const router = useRouter()
const toast = useToast()
const { detail, scriptId, refresh } = useScriptDetail()
const { locations, load: loadLocations } = useScriptLocations(scriptId)
const locationNames = computed(() => locations.value.map(location => location.name))

const numberFormat = computed(() => new Intl.NumberFormat(locale.value))
const scenes = computed(() => detail.value?.scenes ?? [])

const expanded = ref<Set<string>>(new Set())
const castStates = ref<Record<string, CastState>>({})

function isExpanded(sceneId: string): boolean {
  return expanded.value.has(sceneId)
}

function indexLabel(index: number): string {
  return String(index + 1).padStart(2, '0')
}

async function loadCast(sceneId: string): Promise<void> {
  const existing = castStates.value[sceneId]
  if (existing && !existing.error) {
    return
  }
  castStates.value = {
    ...castStates.value,
    [sceneId]: { loading: true, error: false, entries: [] },
  }
  try {
    const [scene, characters] = await Promise.all([
      call(window.api.scenes.get(scriptId.value, sceneId)),
      call(window.api.characters.list(scriptId.value)),
    ])
    const cardNames = new Map(characters.map(character => [character.id, character.name]))
    castStates.value = {
      ...castStates.value,
      [sceneId]: {
        loading: false,
        error: false,
        entries: summarizeScriptSceneCast(scene.blocks, cardNames),
      },
    }
  }
  catch {
    castStates.value = {
      ...castStates.value,
      [sceneId]: { loading: false, error: true, entries: [] },
    }
  }
}

function toggleScene(scene: ScriptSceneSummaryDto): void {
  const next = new Set(expanded.value)
  if (next.has(scene.id)) {
    next.delete(scene.id)
  }
  else {
    next.add(scene.id)
    void loadCast(scene.id)
  }
  expanded.value = next
}

function openInWrite(sceneId: string): void {
  void router.push({
    name: 'workbench-write',
    params: { scriptId: scriptId.value },
    query: { scene: sceneId },
  })
}

const reorderBusy = ref(false)

async function moveScene(index: number, delta: number): Promise<void> {
  const list = scenes.value
  const target = index + delta
  if (reorderBusy.value || target < 0 || target >= list.length) {
    return
  }
  const ids = list.map(scene => scene.id)
  const [moved] = ids.splice(index, 1)
  if (!moved) {
    return
  }
  ids.splice(target, 0, moved)

  reorderBusy.value = true
  try {
    await call(window.api.scenes.reorder(scriptId.value, { sceneIds: ids }))
    await refresh()
  }
  catch (cause) {
    if (cause instanceof ApiError && cause.name === 'SCRIPT_SCENE_ORDER_CONFLICT') {
      toast.show({
        tone: 'error',
        title: t('script.shell.scenes.errorOrderConflict'),
      })
      await refresh()
    }
    else {
      toast.show({
        tone: 'error',
        title: t('script.shell.scenes.reorderError'),
      })
    }
  }
  finally {
    reorderBusy.value = false
  }
}

const editTarget = ref<ScriptSceneSummaryDto | null>(null)
const dialogOpen = ref(false)
const dialogMode = ref<'create' | 'edit'>('edit')
const editBusy = ref(false)
const editError = ref('')

function openCreate(): void {
  dialogMode.value = 'create'
  editTarget.value = null
  dialogOpen.value = true
  editError.value = ''
  editBusy.value = false
}

function openEdit(scene: ScriptSceneSummaryDto): void {
  dialogMode.value = 'edit'
  editError.value = ''
  editTarget.value = scene
  dialogOpen.value = true
}

function closeEdit(): void {
  if (editBusy.value) {
    return
  }
  dialogOpen.value = false
  editTarget.value = null
  editError.value = ''
}

async function submitEdit(payload: { title: string, location: string }): Promise<void> {
  if (editBusy.value) {
    return
  }
  const target = editTarget.value
  if (dialogMode.value === 'edit' && !target) {
    return
  }
  editBusy.value = true
  editError.value = ''
  try {
    if (dialogMode.value === 'create') {
      await call(window.api.scenes.create(scriptId.value, {
        title: payload.title,
        location: payload.location,
      }))
    }
    else if (target) {
      await call(window.api.scenes.update(scriptId.value, target.id, {
        title: payload.title,
        location: payload.location,
      }))
    }
    await refresh()
    void loadLocations()
    dialogOpen.value = false
    editTarget.value = null
    toast.show({
      tone: 'success',
      title: dialogMode.value === 'create'
        ? t('script.shell.scenes.createToast')
        : t('script.shell.scenes.updateToast'),
    })
  }
  catch (cause) {
    if (cause instanceof ApiError) {
      if (cause.name === 'SCRIPT_TEXT_REQUIRED') {
        editError.value = t('script.shell.scenes.errorRequired')
      }
      else if (cause.name === 'SCRIPT_TEXT_TOO_LONG') {
        editError.value = t('script.shell.scenes.errorTooLong')
      }
      else {
        editError.value = dialogMode.value === 'create'
          ? t('script.shell.scenes.createError')
          : t('script.shell.scenes.saveError')
      }
    }
    else {
      editError.value = dialogMode.value === 'create'
        ? t('script.shell.scenes.createError')
        : t('script.shell.scenes.saveError')
    }
  }
  finally {
    editBusy.value = false
  }
}

const deleteTarget = ref<ScriptSceneSummaryDto | null>(null)
const deleteBusy = ref(false)
const deleteError = ref('')

function openDelete(scene: ScriptSceneSummaryDto): void {
  deleteError.value = ''
  deleteTarget.value = scene
}

function closeDelete(): void {
  if (deleteBusy.value) {
    return
  }
  deleteTarget.value = null
  deleteError.value = ''
}

async function confirmDelete(): Promise<void> {
  const target = deleteTarget.value
  if (!target || deleteBusy.value) {
    return
  }
  deleteBusy.value = true
  deleteError.value = ''
  try {
    await call(window.api.scenes.remove(scriptId.value, target.id))
    await refresh()
    deleteTarget.value = null
    toast.show({
      tone: 'success',
      title: t('script.shell.scenes.deleteToast'),
    })
  }
  catch (cause) {
    if (cause instanceof ApiError && cause.name === 'SCRIPT_SCENE_NOT_FOUND') {
      await refresh()
      deleteTarget.value = null
      toast.show({
        tone: 'success',
        title: t('script.shell.scenes.deleteToast'),
      })
    }
    else {
      deleteError.value = t('script.shell.scenes.deleteError')
    }
  }
  finally {
    deleteBusy.value = false
  }
}
</script>

<template>
  <div class="mx-auto flex w-full max-w-5xl flex-col gap-6 px-8 py-8">
    <WorkbenchPageHeader :title="t('script.shell.scenes.title')">
      <template #actions>
        <Button variant="primary" size="sm" @click="openCreate">
          <Plus class="size-3.5" :stroke-width="1.8" />
          {{ t('script.shell.scenes.new') }}
        </Button>
      </template>
    </WorkbenchPageHeader>

    <EmptyState
      v-if="scenes.length === 0"
      :title="t('script.shell.scenes.emptyTitle')"
      :description="t('script.shell.scenes.emptyDescription')"
    >
      <template #icon>
        <Clapperboard class="size-4" :stroke-width="1.8" />
      </template>
    </EmptyState>

    <Card v-else :padded="false" class="overflow-hidden">
      <ul class="divide-y divide-line">
        <li v-for="(scene, index) in scenes" :key="scene.id">
          <div class="flex items-center gap-2 px-4 py-3">
            <span class="w-6 shrink-0 font-mono text-[11px] text-muted">
              {{ indexLabel(index) }}
            </span>
            <div class="min-w-0 flex-1">
              <p class="truncate text-[13.5px] font-medium text-ink">
                {{ scene.title }}
              </p>
              <p class="mt-0.5 truncate text-[11.5px] text-muted">
                {{
                  t('script.shell.scenes.sceneMeta', {
                    location: scene.location.trim() || t('script.shell.scenes.noLocation'),
                    chars: numberFormat.format(scene.contentChars),
                  })
                }}
              </p>
            </div>

            <div class="flex shrink-0 items-center gap-0.5">
              <IconButton
                :label="t('script.shell.scenes.castToggleAriaLabel', { title: scene.title })"
                class="size-8"
                :aria-expanded="isExpanded(scene.id)"
                @click="toggleScene(scene)"
              >
                <component
                  :is="isExpanded(scene.id) ? ChevronDown : ChevronRight"
                  class="size-4"
                  :stroke-width="1.8"
                />
              </IconButton>
              <IconButton
                :label="t('script.shell.scenes.editAriaLabel', { title: scene.title })"
                class="size-8"
                @click="openEdit(scene)"
              >
                <Pencil class="size-3.5" :stroke-width="1.8" />
              </IconButton>
              <IconButton
                :label="t('script.shell.scenes.moveUp')"
                class="size-8"
                :disabled="index === 0 || reorderBusy"
                @click="moveScene(index, -1)"
              >
                <ArrowUp class="size-3.5" :stroke-width="1.8" />
              </IconButton>
              <IconButton
                :label="t('script.shell.scenes.moveDown')"
                class="size-8"
                :disabled="index === scenes.length - 1 || reorderBusy"
                @click="moveScene(index, 1)"
              >
                <ArrowDown class="size-3.5" :stroke-width="1.8" />
              </IconButton>
              <IconButton
                :label="t('script.shell.scenes.deleteAriaLabel', { title: scene.title })"
                class="size-8"
                @click="openDelete(scene)"
              >
                <Trash2 class="size-3.5" :stroke-width="1.8" />
              </IconButton>
            </div>
          </div>

          <div v-if="isExpanded(scene.id)" class="bg-surface-2 px-4 py-3">
            <p class="mb-2 text-[11px] font-medium tracking-[0.12em] text-muted uppercase">
              {{ t('script.shell.scenes.castTitle') }}
            </p>

            <template v-if="castStates[scene.id]?.loading">
              <p class="text-[12px] text-muted">
                {{ t('script.shell.scenes.castLoading') }}
              </p>
            </template>

            <div v-else-if="castStates[scene.id]?.error" class="flex flex-wrap items-center gap-2">
              <p class="text-[12px] text-danger">
                {{ t('script.shell.scenes.castError') }}
              </p>
              <Button variant="outline" size="sm" @click="loadCast(scene.id)">
                {{ t('script.shell.common.retry') }}
              </Button>
            </div>

            <p
              v-else-if="!castStates[scene.id] || castStates[scene.id].entries.length === 0"
              class="text-[12px] text-muted"
            >
              {{ t('script.shell.scenes.castEmpty') }}
            </p>

            <div v-else class="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span
                v-for="entry in castStates[scene.id].entries"
                :key="entry.name"
                class="flex items-center gap-1.5 text-[12.5px] text-ink-soft"
              >
                <UserRound class="size-3.5 text-muted" :stroke-width="1.8" />
                <span class="font-medium text-ink">{{ entry.name }}</span>
                <span class="font-mono text-[11px] text-muted">
                  {{ t('script.shell.scenes.dialogueCount', { count: entry.dialogueCount }) }}
                </span>
              </span>
            </div>

            <div class="mt-3">
              <Button variant="outline" size="sm" @click="openInWrite(scene.id)">
                <PenLine class="size-3.5" :stroke-width="1.8" />
                {{ t('script.shell.scenes.openInWrite') }}
              </Button>
            </div>
          </div>
        </li>
      </ul>
    </Card>

    <SceneEditDialog
      :open="dialogOpen"
      :mode="dialogMode"
      :initial-title="editTarget?.title ?? ''"
      :initial-location="editTarget?.location ?? ''"
      :locations="locationNames"
      :loading="editBusy"
      :error="editError"
      @update:open="(value) => { if (!value) closeEdit() }"
      @submit="submitEdit"
    />

    <ConfirmDialog
      :open="deleteTarget !== null"
      :title="t('script.shell.scenes.deleteTitle')"
      :message="t('script.shell.scenes.deleteMessage', { title: deleteTarget?.title ?? '' })"
      :confirm-text="t('script.shell.scenes.delete')"
      :loading="deleteBusy"
      :error="deleteError"
      @update:open="(value) => { if (!value) closeDelete() }"
      @confirm="confirmDelete"
    />
  </div>
</template>
