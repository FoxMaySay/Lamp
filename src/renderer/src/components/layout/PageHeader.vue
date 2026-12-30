<script setup lang="ts">
/**
 * Shared page header: a 22px title with the required accent bar, optional leading/meta slots and
 * page-level actions aligned to the trailing edge.
 */

defineProps<{
  title: string
}>()
</script>

<template>
  <header class="flex min-h-9 shrink-0 flex-wrap items-center gap-3">
    <div class="mr-auto flex min-w-0 items-center gap-3">
      <slot name="leading" />
      <h1
        class="inline-flex min-w-0 items-center gap-2.5 text-[22px] font-semibold leading-tight text-ink"
      >
        <span class="h-5 w-1 shrink-0 rounded-full bg-accent" aria-hidden="true" />
        <span class="truncate">{{ title }}</span>
      </h1>
      <slot name="meta" />
    </div>
    <slot />
  </header>
</template>
