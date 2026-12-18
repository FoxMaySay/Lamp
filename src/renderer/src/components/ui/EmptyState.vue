<script setup lang="ts">
/**
 * Placeholder for filtered or empty collections; keeps icon, copy and action on one axis.
 */

defineProps<{
  title: string
  description?: string
}>()
</script>

<template>
  <div class="flex flex-col items-center justify-center gap-3 rounded-card border border-dashed border-line px-6 py-12 text-center">
    <div class="grid size-10 place-items-center rounded-full bg-surface-2 text-muted">
      <slot name="icon" />
    </div>
    <div class="space-y-1">
      <p class="text-[13.5px] font-medium text-ink">
        {{ title }}
      </p>
      <p v-if="description" class="max-w-xs text-[12px] leading-5 text-muted">
        {{ description }}
      </p>
    </div>
    <slot name="action" />
  </div>
</template>
