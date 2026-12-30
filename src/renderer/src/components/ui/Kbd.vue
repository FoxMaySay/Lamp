<script setup lang="ts">
/**
 * Keyboard hint chip, used beside shortcuts such as the command palette trigger.
 */
</script>

<template>
  <kbd
    class="inline-flex h-5 min-w-5 items-center justify-center rounded-sm border border-line bg-default px-1.5 font-mono text-[10.5px] text-muted"
  >
    <slot />
  </kbd>
</template>
