<script setup lang="ts">
/**
 * Settings section: an optional muted title above one bordered surface card, matching the grouped
 * list rhythm of the settings hub and its detail panes.
 */

defineProps<{ title?: string }>()
</script>

<template>
  <section class="flex flex-col gap-2">
    <h2 v-if="title" class="px-3 text-[13px] font-medium text-muted">
      {{ title }}
    </h2>
    <div class="overflow-hidden rounded-card border border-line bg-surface shadow-soft">
      <slot />
    </div>
  </section>
</template>
