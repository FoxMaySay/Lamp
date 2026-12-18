<script setup lang="ts">
/**
 * One-line tooltip. TooltipProvider is mounted once in the shell; this wrapper only adds visuals.
 */
import { TooltipArrow, TooltipContent, TooltipPortal, TooltipRoot, TooltipTrigger } from 'reka-ui'

withDefaults(
  defineProps<{
    content: string
    side?: 'top' | 'right' | 'bottom' | 'left'
    delay?: number
  }>(),
  { side: 'top', delay: 200 },
)
</script>

<template>
  <TooltipRoot :delay-duration="delay">
    <TooltipTrigger as-child>
      <slot />
    </TooltipTrigger>
    <TooltipPortal>
      <TooltipContent
        :side="side"
        :side-offset="6"
        class="z-50 max-w-64 rounded-md bg-overlay px-2.5 py-1.5 text-[12px] leading-5 text-ink shadow-overlay data-[state=delayed-open]:animate-fade-in"
      >
        {{ content }}
        <TooltipArrow class="fill-overlay" :width="10" :height="5" />
      </TooltipContent>
    </TooltipPortal>
  </TooltipRoot>
</template>
