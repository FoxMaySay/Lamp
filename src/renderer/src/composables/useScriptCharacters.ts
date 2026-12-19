/**
 * Character and relation state for the character pages: one loader shared by the list, detail tabs
 * and dialogs so local mutations stay consistent without refetching the whole script.
 */

import type { ScriptCharacterDto, ScriptCharacterRelationDto } from '@shared/types'
import type { Ref } from 'vue'
import { call } from '@renderer/lib/api'
import { ref, watch } from 'vue'

export function useScriptCharacters(scriptId: Ref<string>) {
  const characters = ref<ScriptCharacterDto[]>([])
  const relations = ref<ScriptCharacterRelationDto[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function load(): Promise<void> {
    if (!scriptId.value) {
      return
    }
    loading.value = true
    error.value = null
    try {
      const [nextCharacters, nextRelations] = await Promise.all([
        call(window.api.characters.list(scriptId.value)),
        call(window.api.characters.relations(scriptId.value)),
      ])
      characters.value = nextCharacters
      relations.value = nextRelations
    }
    catch (cause) {
      error.value = cause instanceof Error
        ? cause.message
        : String(cause)
    }
    finally {
      loading.value = false
    }
  }

  function replaceCharacter(next: ScriptCharacterDto): void {
    characters.value = characters.value.map(item => item.id === next.id
      ? next
      : item)
  }

  function appendCharacter(next: ScriptCharacterDto): void {
    characters.value = [
      ...characters.value,
      next,
    ]
  }

  function removeCharacter(characterId: string): void {
    characters.value = characters.value.filter(item => item.id !== characterId)
    relations.value = relations.value.filter(item =>
      item.fromCharacterId !== characterId && item.toCharacterId !== characterId,
    )
  }

  function upsertRelation(next: ScriptCharacterRelationDto): void {
    const exists = relations.value.some(item => item.id === next.id)
    relations.value = exists
      ? relations.value.map(item => item.id === next.id
          ? next
          : item)
      : [
          ...relations.value,
          next,
        ]
  }

  function removeRelation(relationId: string): void {
    relations.value = relations.value.filter(item => item.id !== relationId)
  }

  watch(scriptId, load, { immediate: true })

  return {
    characters,
    relations,
    loading,
    error,
    load,
    appendCharacter,
    replaceCharacter,
    removeCharacter,
    upsertRelation,
    removeRelation,
  }
}
