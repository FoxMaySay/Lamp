<script setup lang="ts">
/**
 * Action button: the single variant source for every clickable surface in the app.
 *
 * `class` is a declared prop so callers can extend layout without fighting attribute merging.
 */

import type { VariantProps } from 'class-variance-authority'
import { cn } from '@renderer/lib/utils'
import { cva } from 'class-variance-authority'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    variant?: NonNullable<Variants['variant']>
    size?: NonNullable<Variants['size']>
    type?: 'button' | 'submit' | 'reset'
    class?: string
  }>(),
  { variant: 'secondary', size: 'md', type: 'button' },
)

const buttonVariants = cva(
  'inline-flex cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50',
  {
    variants: {
      variant: {
        'primary': 'bg-accent text-accent-ink hover:bg-accent-hover',
        'secondary': 'bg-default text-ink hover:bg-default-hover',
        'tertiary': 'text-muted hover:bg-fill hover:text-ink',
        'outline': 'border border-line text-ink-soft hover:bg-fill hover:text-ink',
        'ghost': 'text-ink-soft hover:bg-fill hover:text-ink',
        'danger': 'bg-danger text-danger-ink hover:bg-danger-hover',
        'danger-soft': 'bg-danger-soft text-danger-soft-foreground hover:bg-danger-soft-hover',
      },
      size: {
        sm: 'h-8 px-3 text-[14px]',
        md: 'h-9 px-4 text-[14px]',
        lg: 'h-11 px-5 text-[14px]',
        icon: 'size-9',
      },
    },
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
)

type Variants = VariantProps<typeof buttonVariants>
</script>

<template>
  <button :type="type" :class="cn(buttonVariants({ variant, size }), props.class)" v-bind="$attrs">
    <slot />
  </button>
</template>
