<script setup lang="ts">
/**
 * Primary navigation: brand, the two work areas, and the Electron version running the app.
 */

import type { Component } from 'vue'
import { useRuntimeInfo } from '@renderer/composables/useRuntimeInfo'
import { Diamond, LayoutGrid, Settings2 } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

interface NavItem {
  to: string
  labelKey: string
  icon: Component
}

const { t } = useI18n()

const workItems: NavItem[] = [
  { to: '/workspace', labelKey: 'app.nav.workspace', icon: LayoutGrid },
]

const systemItems: NavItem[] = [
  { to: '/settings', labelKey: 'app.nav.settings', icon: Settings2 },
]

const { info } = useRuntimeInfo()

const electronVersion = computed(() => info.value?.electron ?? '—')

const navClass
  = 'flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink'
const navActiveClass = 'bg-accent-soft text-accent hover:bg-accent-soft hover:text-accent'
</script>

<template>
  <aside class="flex w-58 shrink-0 flex-col border-r border-line bg-surface px-3 py-4">
    <div class="drag-region flex items-center gap-2.5 px-1.5 pb-5">
      <div
        class="grid size-8 place-items-center rounded-lg border border-accent/25 bg-accent-soft text-accent"
      >
        <Diamond class="size-4" :stroke-width="1.8" />
      </div>
      <div class="leading-tight">
        <p class="text-[13.5px] font-semibold tracking-wide text-ink">
          inksss
        </p>
        <p class="text-[10.5px] tracking-[0.14em] text-muted uppercase">
          moke studio
        </p>
      </div>
    </div>

    <nav class="flex flex-col gap-4">
      <div class="space-y-0.5">
        <p class="px-2.5 pb-1 text-[10.5px] font-medium tracking-[0.12em] text-muted uppercase">
          {{ t('app.sidebar.workspaceSection') }}
        </p>
        <RouterLink
          v-for="item in workItems"
          :key="item.to"
          :to="item.to"
          :class="navClass"
          :active-class="navActiveClass"
        >
          <component :is="item.icon" class="size-4" :stroke-width="1.8" />
          {{ t(item.labelKey) }}
        </RouterLink>
      </div>

      <div class="space-y-0.5">
        <p class="px-2.5 pb-1 text-[10.5px] font-medium tracking-[0.12em] text-muted uppercase">
          {{ t('app.sidebar.systemSection') }}
        </p>
        <RouterLink
          v-for="item in systemItems"
          :key="item.to"
          :to="item.to"
          :class="navClass"
          :active-class="navActiveClass"
        >
          <component :is="item.icon" class="size-4" :stroke-width="1.8" />
          {{ t(item.labelKey) }}
        </RouterLink>
      </div>
    </nav>

    <div class="mt-auto flex items-center gap-2 px-1 pt-6 text-[11px] text-muted">
      <span class="size-1.5 rounded-full bg-accent" />
      Electron {{ electronVersion }}
    </div>
  </aside>
</template>
