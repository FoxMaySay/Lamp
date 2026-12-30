<script setup lang="ts">
/**
 * Label, control and hint composition. The control stays a separate component, so this file never
 * owns input appearance.
 */

defineProps<{
  label: string
  hint?: string
  forId?: string
}>()
</script>

<template>
  <div class="space-y-1.5">
    <label :for="forId" class="block text-[12.5px] font-medium text-ink-soft">{{ label }}</label>
    <slot />
    <p v-if="hint" class="text-[11.5px] leading-5 text-muted">
      {{ hint }}
    </p>
  </div>
</template>
