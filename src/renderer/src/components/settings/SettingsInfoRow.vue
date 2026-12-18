<script setup lang="ts">
/**
 * Read-only key/value row for settings detail panes; the label takes a fixed share so values of
 * consecutive rows line up on the right edge.
 */

withDefaults(
  defineProps<{
    label: string
    value: string
    showDivider?: boolean
  }>(),
  { showDivider: false },
)
</script>

<template>
  <div>
    <div class="flex min-h-[48px] items-center gap-4 px-4 py-2.5">
      <span class="w-[36%] shrink-0 truncate text-[12.5px] text-muted">
        {{ label }}
      </span>
      <span class="min-w-0 flex-1 truncate text-right text-[13px] font-medium text-ink">
        {{ value }}
      </span>
    </div>
    <div v-if="showDivider" class="mx-4 h-px bg-line" />
  </div>
</template>
