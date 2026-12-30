<script setup lang="ts">
/**
 * Shared 44px app header: brand or back navigation on the left, page actions on the right.
 */

import { ArrowLeft, Feather } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

defineProps<{
  title: string
  backTo?: string
}>()

const { t } = useI18n()
</script>

<template>
  <header class="flex h-11 shrink-0 items-center justify-between border-b border-line-subtle px-6">
    <div class="flex min-w-0 items-center gap-2">
      <RouterLink
        v-if="backTo"
        :to="backTo"
        class="-ml-1 grid size-7 shrink-0 place-items-center rounded-sm text-fg-muted transition-colors duration-100 hover:bg-state-hover hover:text-fg active:bg-state-pressed"
        :aria-label="t('settings.back')"
      >
        <ArrowLeft :size="16" :stroke-width="1.5" aria-hidden="true" />
      </RouterLink>
      <Feather v-else :size="16" :stroke-width="1.5" class="shrink-0 text-fg-muted" aria-hidden="true" />
      <h1 class="truncate text-ui font-semibold text-fg">
        {{ title }}
      </h1>
    </div>
    <div class="flex shrink-0 items-center gap-3">
      <slot name="actions" />
    </div>
  </header>
</template>
