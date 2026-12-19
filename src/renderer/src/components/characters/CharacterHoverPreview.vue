<script setup lang="ts">
/**
 * Floating portrait card shown at the top of the script editor while hovering a character.
 * Pointer events pass through so the card never blocks selection or typing.
 */

import type { ScriptCharacterDto } from '@shared/types'
import { useI18n } from 'vue-i18n'
import CharacterAvatar from './CharacterAvatar.vue'

defineProps<{
  character: ScriptCharacterDto | null
}>()

const { t } = useI18n()
</script>

<template>
  <div
    v-if="character"
    class="absolute top-0 left-1/2 w-56 -translate-x-1/2 overflow-hidden rounded-2xl border border-line bg-overlay/95 p-2 shadow-overlay backdrop-blur"
  >
    <CharacterAvatar
      v-if="character.image"
      :name="character.name"
      :image="character.image"
      variant="portrait"
    />
    <div
      v-else
      class="flex h-32 w-full flex-col items-center justify-center gap-2 rounded-xl bg-accent-soft text-accent-soft-foreground"
    >
      <CharacterAvatar :name="character.name" size="lg" />
      <span class="px-3 text-center text-[11px] text-muted">
        {{ t('script.editor.characterHover.noImageHint') }}
      </span>
    </div>
    <p class="mt-2 truncate px-1.5 pb-0.5 text-[13px] font-medium text-ink">
      {{ character.name }}
    </p>
  </div>
</template>
