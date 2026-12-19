/**
 * Writing-page data: active scene selection, scene body, roster and previous-heading prefetch.
 *
 * The page owns only the editor ref; this composable queries scenes and the roster through IPC,
 * surfaces failures with toast, and flushes the editor before loading the previous scene heading.
 */

import type { ScriptCharacterDto, ScriptCharacterRosterEntry, ScriptSceneDto, ScriptSceneSummaryDto } from '@shared/types'
import type { ComputedRef, Ref } from 'vue'
import { useScriptDetail } from '@renderer/composables/useScriptDetail'
import { useToast } from '@renderer/composables/useToast'
import { call } from '@renderer/lib/api'
import { defaultSceneTitle, scriptSceneHeadingText } from '@shared/utils/script-blocks'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

export interface ScriptWriteSceneState {
  scriptId: Ref<string>
  activeScene: ComputedRef<ScriptSceneSummaryDto | null>
  activeSceneNumber: ComputedRef<number>
  previousSceneHeading: ComputedRef<string | null>
  sceneBody: Ref<ScriptSceneDto | null>
  roster: Ref<ScriptCharacterRosterEntry[]>
  characters: Ref<ScriptCharacterDto[]>
  handleCreated: (sceneId: string) => Promise<void>
  handleSaved: () => void
  createScene: () => Promise<void>
  handleCharactersChanged: () => void
}

export function useScriptWriteScene(options: {
  flush: () => Promise<void> | undefined
}): ScriptWriteSceneState {
  const { t } = useI18n()
  const route = useRoute()
  const router = useRouter()
  const toast = useToast()
  const { detail, scriptId, refresh } = useScriptDetail()

  const scenes = computed<ScriptSceneSummaryDto[]>(() => detail.value?.scenes ?? [])

  function selectedSceneQuery(): string {
    const value = route.query.scene
    return typeof value === 'string'
      ? value
      : ''
  }

  const activeScene = computed<ScriptSceneSummaryDto | null>(() => {
    const wanted = selectedSceneQuery()
    return scenes.value.find(scene => scene.id === wanted) ?? scenes.value[0] ?? null
  })

  const activeSceneId = computed(() => activeScene.value?.id ?? '')

  const activeSceneNumber = computed(() => {
    const index = scenes.value.findIndex(scene => scene.id === activeSceneId.value)
    return index >= 0
      ? index + 1
      : 1
  })

  const previousSceneId = computed(() => {
    const index = scenes.value.findIndex(scene => scene.id === activeSceneId.value)
    return index > 0
      ? (scenes.value[index - 1]?.id ?? null)
      : null
  })

  const sceneBody = ref<ScriptSceneDto | null>(null)
  let bodyRequest = 0

  watch(activeSceneId, async (id) => {
    const request = ++bodyRequest
    if (!id) {
      sceneBody.value = null
      return
    }
    try {
      const scene = await call(window.api.scenes.get(scriptId.value, id))
      if (request === bodyRequest) {
        sceneBody.value = scene
      }
    }
    catch {
      if (request === bodyRequest) {
        sceneBody.value = null
        toast.show({
          tone: 'error',
          title: t('script.editor.loadError'),
        })
      }
    }
  }, { immediate: true })

  const roster = ref<ScriptCharacterRosterEntry[]>([])
  const characters = ref<ScriptCharacterDto[]>([])

  async function reloadRoster(): Promise<void> {
    try {
      roster.value = await call(window.api.characters.roster(scriptId.value))
    }
    catch {
      toast.show({
        tone: 'error',
        title: t('script.editor.rosterLoadError'),
      })
    }
  }

  async function reloadCharacters(): Promise<void> {
    try {
      characters.value = await call(window.api.characters.list(scriptId.value))
    }
    catch {
      characters.value = []
    }
  }

  watch(scriptId, () => {
    void reloadRoster()
    void reloadCharacters()
  }, { immediate: true })

  const previousHeading = ref<string | null>(null)

  watch(previousSceneId, async (id) => {
    previousHeading.value = null
    if (!id) {
      return
    }
    await options.flush()
    try {
      const scene = await call(window.api.scenes.get(scriptId.value, id))
      if (previousSceneId.value !== id) {
        return
      }
      previousHeading.value = scriptSceneHeadingText(scene.blocks) ?? ''
    }
    catch {
      if (previousSceneId.value === id) {
        previousHeading.value = ''
        toast.show({
          tone: 'error',
          title: t('script.editor.loadError'),
        })
      }
    }
  }, { immediate: true })

  const previousSceneHeading = computed(() => previousSceneId.value
    ? (previousHeading.value ?? '')
    : null)

  function selectScene(sceneId: string): void {
    void router.replace({
      query: { ...route.query, scene: sceneId },
    })
  }

  async function handleCreated(sceneId: string): Promise<void> {
    await refresh()
    selectScene(sceneId)
  }

  function handleSaved(): void {
    void refresh()
    void reloadRoster()
  }

  async function createScene(): Promise<void> {
    await options.flush()
    try {
      const scene = await call(window.api.scenes.create(scriptId.value, {
        title: defaultSceneTitle(scenes.value.length + 1),
      }))
      await refresh()
      selectScene(scene.id)
      toast.show({
        tone: 'success',
        title: t('script.shell.write.createToast'),
      })
    }
    catch {
      toast.show({
        tone: 'error',
        title: t('script.shell.write.createError'),
      })
    }
  }

  function handleCharactersChanged(): void {
    void reloadRoster()
    void reloadCharacters()
  }

  return {
    scriptId,
    activeScene,
    activeSceneNumber,
    previousSceneHeading,
    sceneBody,
    roster,
    characters,
    handleCreated,
    handleSaved,
    createScene,
    handleCharactersChanged,
  }
}
