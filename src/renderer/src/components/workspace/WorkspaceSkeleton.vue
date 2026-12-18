<script setup lang="ts">
/**
 * Loading placeholder for the workspace list: six pulse-soft cards shaped like the chosen layout.
 */

import type { WorkspaceLayout } from './types'
import Card from '@renderer/components/ui/Card.vue'

defineProps<{
  layout: WorkspaceLayout
}>()
</script>

<template>
  <div
    :class="layout === 'grid'
      ? 'grid gap-4 sm:grid-cols-2 xl:grid-cols-3'
      : 'flex flex-col gap-3'"
    role="status"
    aria-busy="true"
  >
    <Card
      v-for="index in 6"
      :key="index"
      :class="layout === 'grid' ? 'flex h-full flex-col gap-4' : 'flex items-center gap-4'"
    >
      <div v-if="layout === 'grid'" class="animate-pulse-soft flex h-full flex-col gap-4">
        <div class="flex items-start justify-between">
          <div class="size-9 rounded-lg bg-surface-2" />
          <div class="flex gap-1">
            <div class="size-8 rounded-lg bg-surface-2" />
            <div class="size-8 rounded-lg bg-surface-2" />
          </div>
        </div>
        <div class="space-y-2">
          <div class="h-4 w-2/3 rounded bg-surface-2" />
          <div class="h-3 w-1/3 rounded bg-surface-2" />
        </div>
        <div class="mt-auto flex items-center justify-between border-t border-line pt-3">
          <div class="h-3 w-24 rounded bg-surface-2" />
          <div class="h-3 w-12 rounded bg-surface-2" />
        </div>
      </div>

      <div v-else class="animate-pulse-soft flex w-full items-center gap-4">
        <div class="size-9 shrink-0 rounded-lg bg-surface-2" />
        <div class="min-w-0 flex-1 space-y-2">
          <div class="h-4 w-1/3 rounded bg-surface-2" />
          <div class="h-3 w-1/4 rounded bg-surface-2" />
        </div>
        <div class="h-3 w-24 shrink-0 rounded bg-surface-2" />
      </div>
    </Card>
  </div>
</template>
