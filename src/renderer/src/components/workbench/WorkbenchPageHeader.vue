<script setup lang="ts">
/**
 * Shared page header for workbench pages: accent bar, title, optional count badge and actions.
 *
 * Pages place it as the first child of the same padded container so every page title lands at the
 * same top-left position, with no description line underneath.
 */

defineProps<{
  title: string
}>()
</script>

<template>
  <header class="flex flex-wrap items-center justify-between gap-3">
    <div class="flex min-w-0 items-center gap-2.5">
      <span class="h-5 w-1 shrink-0 rounded-full bg-accent" />
      <h1 class="font-display text-[22px] leading-tight font-semibold text-ink">
        {{ title }}
      </h1>
      <slot name="meta" />
    </div>
    <div v-if="$slots.actions" class="flex shrink-0 items-center gap-2">
      <slot name="actions" />
    </div>
  </header>
</template>
