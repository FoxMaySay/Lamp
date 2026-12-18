<script setup lang="ts">
/**
 * Small status marker. The sample variant is dashed on purpose: it flags numbers that no real
 * generation run produced.
 */

import type { VariantProps } from 'class-variance-authority'
import { cn } from '@renderer/lib/utils'
import { cva } from 'class-variance-authority'

const props = withDefaults(
  defineProps<{
    variant?: NonNullable<Variants['variant']>
    class?: string
  }>(),
  { variant: 'neutral' },
)

const badgeVariants = cva(
  'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium leading-5',
  {
    variants: {
      variant: {
        neutral: 'bg-default text-ink-soft',
        accent: 'bg-accent-soft text-accent-soft-foreground',
        success: 'bg-success-soft text-success-soft-foreground',
        warning: 'bg-warning-soft text-warning-soft-foreground',
        outline: 'border border-line text-ink-soft',
        sample: 'border border-dashed border-line-strong text-muted',
      },
    },
    defaultVariants: { variant: 'neutral' },
  },
)

type Variants = VariantProps<typeof badgeVariants>
</script>

<template>
  <span :class="cn(badgeVariants({ variant }), props.class)">
    <slot />
  </span>
</template>
