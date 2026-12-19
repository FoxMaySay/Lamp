<script setup lang="ts">
/**
 * Full-size character portrait dialog opened from an avatar on the character pages.
 */

import Modal from '@renderer/components/ui/Modal.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  open: boolean
  name: string
  image: string
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
}>()

const { t } = useI18n()
</script>

<template>
  <Modal
    :open="open"
    :title="name"
    :description="t('script.shell.characters.image.previewHint')"
    size="full"
    @update:open="(value) => emit('update:open', value)"
  >
    <div class="flex items-center justify-center rounded-xl bg-surface-2 p-3">
      <img
        v-if="image"
        :src="image"
        :alt="name"
        class="h-[72vh] w-full rounded-lg object-contain"
        draggable="false"
      >
    </div>
  </Modal>
</template>
