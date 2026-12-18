<script setup lang="ts">
/**
 * Settings section: a muted title above one bordered surface card, matching the grouped list
 * rhythm of the settings hub and its detail panes.
 */

defineProps<{ title: string }>()
</script>

<template>
  <section class="flex flex-col gap-2">
    <h2 class="px-3 text-[12px] font-medium text-muted">
      {{ title }}
    </h2>
    <div class="overflow-hidden rounded-card border border-line bg-surface shadow-soft">
      <slot />
    </div>
  </section>
</template>
