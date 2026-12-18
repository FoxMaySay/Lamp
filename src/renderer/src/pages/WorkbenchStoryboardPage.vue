<script setup lang="ts">
/**
 * Storyboard page: one card per scene with its shots and an inline add-shot form.
 *
 * Shots are listed once through the storyboard IPC and grouped by the scene summaries from the
 * shared detail query, so scene order and shot order follow the main-process rules.
 */

import type { ScriptStoryboardDto } from '@shared/types'
import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import ConfirmDialog from '@renderer/components/ui/ConfirmDialog.vue'
import EmptyState from '@renderer/components/ui/EmptyState.vue'
import StoryboardSceneGroup from '@renderer/components/workbench/StoryboardSceneGroup.vue'
import { useScriptDetail } from '@renderer/composables/useScriptDetail'
import { useToast } from '@renderer/composables/useToast'
import { ApiError, call } from '@renderer/lib/api'
import { Aperture, Plus } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

const { t } = useI18n()
const router = useRouter()
const toast = useToast()
const { detail, scriptId, refresh } = useScriptDetail()

const scenes = computed(() => detail.value?.scenes ?? [])
const storyboards = ref<ScriptStoryboardDto[]>([])
const loading = ref(true)
const error = ref(false)

async function load(): Promise<void> {
  loading.value = true
  error.value = false
  try {
    storyboards.value = await call(window.api.storyboards.list(scriptId.value))
  }
  catch {
    storyboards.value = []
    error.value = true
  }
  finally {
    loading.value = false
  }
}

watch(scriptId, () => {
  void load()
}, { immediate: true })

const groups = computed(() => {
  const byScene = new Map<string, ScriptStoryboardDto[]>()
  for (const shot of storyboards.value) {
    const list = byScene.get(shot.sceneId) ?? []
    list.push(shot)
    byScene.set(shot.sceneId, list)
  }
  return scenes.value.map((scene, index) => ({
    scene,
    index,
    shots: byScene.get(scene.id) ?? [],
  }))
})

function onCreated(shot: ScriptStoryboardDto): void {
  storyboards.value = [
    ...storyboards.value,
    shot,
  ]
  void refresh()
}

function goScenes(): void {
  void router.push({
    name: 'workbench-scenes',
    params: { scriptId: scriptId.value },
  })
}

const deleteTarget = ref<ScriptStoryboardDto | null>(null)
const deleteBusy = ref(false)
const deleteError = ref('')

function openDelete(shot: ScriptStoryboardDto): void {
  deleteError.value = ''
  deleteTarget.value = shot
}

function closeDelete(): void {
  if (deleteBusy.value) {
    return
  }
  deleteTarget.value = null
  deleteError.value = ''
}

async function removeShot(target: ScriptStoryboardDto): Promise<void> {
  storyboards.value = storyboards.value.filter(shot => shot.id !== target.id)
  deleteTarget.value = null
  toast.show({
    tone: 'success',
    title: t('script.shell.storyboard.deleteToast'),
  })
  await refresh()
}

async function confirmDelete(): Promise<void> {
  const target = deleteTarget.value
  if (!target || deleteBusy.value) {
    return
  }
  deleteBusy.value = true
  deleteError.value = ''
  try {
    await call(window.api.storyboards.remove(scriptId.value, target.id))
    await removeShot(target)
  }
  catch (cause) {
    if (cause instanceof ApiError && cause.name === 'SCRIPT_STORYBOARD_NOT_FOUND') {
      await removeShot(target)
    }
    else {
      deleteError.value = t('script.shell.storyboard.deleteError')
    }
  }
  finally {
    deleteBusy.value = false
  }
}
</script>

<template>
  <div class="mx-auto flex max-w-4xl flex-col gap-6 px-8 py-8">
    <section>
      <p class="text-[11px] tracking-[0.16em] text-accent uppercase">
        {{ t('script.shell.storyboard.kicker') }}
      </p>
      <h1 class="mt-2 font-display text-[30px] leading-tight text-ink">
        {{ t('script.shell.storyboard.title') }}
      </h1>
      <p class="mt-1.5 max-w-3xl text-[13px] leading-6 text-muted">
        {{ t('script.shell.storyboard.description') }}
      </p>
    </section>

    <EmptyState
      v-if="scenes.length === 0"
      :title="t('script.shell.storyboard.emptyTitle')"
      :description="t('script.shell.storyboard.emptyDescription')"
    >
      <template #icon>
        <Aperture class="size-4" :stroke-width="1.8" />
      </template>
      <template #action>
        <Button variant="primary" size="sm" @click="goScenes">
          <Plus class="size-3.5" :stroke-width="1.8" />
          {{ t('script.shell.storyboard.createScene') }}
        </Button>
      </template>
    </EmptyState>

    <template v-else>
      <div v-if="loading" class="text-[13px] text-muted">
        {{ t('app.common.loading') }}
      </div>

      <Alert
        v-else-if="error"
        tone="error"
        :message="t('script.shell.storyboard.loadError')"
      >
        <Button variant="outline" size="sm" class="mt-3" @click="load">
          {{ t('script.shell.common.retry') }}
        </Button>
      </Alert>

      <div v-else class="flex flex-col gap-4">
        <StoryboardSceneGroup
          v-for="group in groups"
          :key="group.scene.id"
          :script-id="scriptId"
          :scene="group.scene"
          :index="group.index"
          :shots="group.shots"
          @created="onCreated"
          @request-delete="openDelete"
        />
      </div>
    </template>

    <ConfirmDialog
      :open="deleteTarget !== null"
      :title="t('script.shell.storyboard.deleteTitle')"
      :message="t('script.shell.storyboard.deleteMessage', { title: deleteTarget?.title ?? '' })"
      :confirm-text="t('script.shell.storyboard.deleteTitle')"
      :loading="deleteBusy"
      :error="deleteError"
      @update:open="(value) => { if (!value) closeDelete() }"
      @confirm="confirmDelete"
    />
  </div>
</template>
