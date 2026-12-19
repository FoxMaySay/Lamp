<script setup lang="ts">
/**
 * Character portrait with an initials fallback; images are optional and a failed image decode falls
 * back to initials instead of showing a broken image.
 */

import { cn } from '@renderer/lib/utils'
import { computed, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    name: string
    image?: string
    size?: 'sm' | 'md' | 'lg' | 'xl'
    variant?: 'avatar' | 'portrait'
  }>(),
  { image: '', size: 'md', variant: 'avatar' },
)

const SIZE_CLASS: Record<'sm' | 'md' | 'lg' | 'xl', string> = {
  sm: 'size-9 text-[13px] rounded-lg',
  md: 'size-12 text-[17px] rounded-xl',
  lg: 'size-16 text-[22px] rounded-2xl',
  xl: 'size-24 text-[32px] rounded-2xl',
}

const failed = ref(false)

watch(() => props.image, () => {
  failed.value = false
})

const showImage = computed(() => Boolean(props.image) && !failed.value)
const initial = computed(() => Array.from(props.name.trim())[0] ?? '?')
</script>

<template>
  <span
    class="inline-grid shrink-0 place-items-center overflow-hidden bg-accent-soft font-display font-semibold text-accent-soft-foreground select-none"
    :class="variant === 'portrait'
      ? 'h-44 w-full rounded-xl text-[34px]'
      : cn(SIZE_CLASS[size], 'aspect-square')"
    aria-hidden="true"
  >
    <img
      v-if="showImage"
      :src="props.image"
      alt=""
      class="size-full object-cover"
      :class="variant === 'portrait' ? 'object-top' : ''"
      draggable="false"
      @error="failed = true"
    >
    <span v-else>{{ initial }}</span>
  </span>
</template>
