<script setup lang="ts">
/**
 * Preset dropdown for scene shot size and time: rendering and mouse selection only.
 *
 * The scene heading owns keyboard navigation on its inputs so IME composition stays native;
 * mousedown.prevent keeps clicks from stealing focus from the active input.
 */

const props = defineProps<{
  open: boolean
  items: readonly string[]
  highlighted: number
}>()

const emit = defineEmits<{
  choose: [index: number]
  highlight: [index: number]
}>()
</script>

<template>
  <div
    v-if="props.open"
    class="absolute top-full left-0 z-30 mt-1 min-w-[5.5rem] rounded-lg border border-line bg-surface p-1 shadow-overlay"
    role="listbox"
    @mousedown.prevent.stop
  >
    <button
      v-for="(item, index) in props.items"
      :key="item"
      type="button"
      role="option"
      :aria-selected="index === props.highlighted"
      class="block w-full cursor-pointer rounded px-2.5 py-1 text-left text-[13px] font-normal tracking-normal whitespace-nowrap transition-colors"
      :class="index === props.highlighted ? 'bg-accent-soft text-accent-soft-foreground' : 'text-ink-soft hover:bg-fill'"
      @mouseenter="emit('highlight', index)"
      @click="emit('choose', index)"
    >
      {{ item }}
    </button>
  </div>
</template>
