<script setup lang="ts">
/**
 * Shot picker opened from the script editor's Shot format: shows the visible shots from the shot
 * library and reports the chosen type back to the editor.
 */

import type { ShotType } from '@shared/types'
import ShotDiagram from '@renderer/components/editor/ShotDiagram.vue'
import Button from '@renderer/components/ui/Button.vue'
import Modal from '@renderer/components/ui/Modal.vue'
import { useShotLibrary } from '@renderer/composables/useShotLibrary'
import { Check } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  open: boolean
  selected: ShotType | null
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  'choose': [shot: ShotType]
}>()

const { t } = useI18n()
const { visibleShots } = useShotLibrary()
</script>

<template>
  <Modal
    :open="props.open"
    :title="t('script.editor.shotPicker.title')"
    :description="t('script.editor.shotPicker.description')"
    size="md"
    @update:open="(value) => emit('update:open', value)"
  >
    <div
      v-if="visibleShots.length === 0"
      class="rounded-xl border border-dashed border-line px-4 py-8 text-center text-[13px] text-muted"
    >
      {{ t('script.editor.shotPicker.empty') }}
    </div>

    <div
      v-else
      role="listbox"
      :aria-label="t('script.editor.shotPicker.listAriaLabel')"
      class="grid grid-cols-2 gap-2.5 sm:grid-cols-3"
    >
      <button
        v-for="shot in visibleShots"
        :key="shot"
        type="button"
        role="option"
        :aria-selected="shot === props.selected"
        class="group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border bg-surface text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        :class="shot === props.selected
          ? 'border-accent bg-accent-soft/40 shadow-soft'
          : 'border-line hover:border-line-strong hover:bg-fill'"
        @click="emit('choose', shot)"
      >
        <span class="relative flex aspect-[4/3] w-full items-center justify-center px-4 py-3 text-ink-soft">
          <ShotDiagram :shot="shot" class="h-full w-full" />
          <span
            v-if="shot === props.selected"
            class="absolute top-2 right-2 grid size-5 place-items-center rounded-md bg-accent text-accent-ink"
          >
            <Check class="size-3.5" :stroke-width="2.4" />
          </span>
        </span>
        <span class="flex flex-col gap-0.5 border-t border-line px-3 py-2">
          <span class="text-[13px] leading-5 font-semibold text-ink">
            {{ t(`script.shots.items.${shot}.label`) }}
          </span>
          <span class="text-[11.5px] leading-4 text-muted">
            {{ t(`script.shots.items.${shot}.hint`) }}
          </span>
        </span>
      </button>
    </div>

    <template #footer>
      <Button variant="ghost" size="sm" @click="emit('update:open', false)">
        {{ t('script.editor.shotPicker.cancel') }}
      </Button>
    </template>
  </Modal>
</template>
