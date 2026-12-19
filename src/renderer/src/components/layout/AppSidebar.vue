<script setup lang="ts">
/**
 * Primary navigation: brand, work areas, and the settings entry pinned to the bottom.
 */

import type { Component } from 'vue'
import lampLogo from '@renderer/assets/lamp-logo.png'
import { Aperture, LayoutGrid, Lightbulb, Settings2, Sparkles } from 'lucide-vue-next'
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
  { to: '/inspiration', labelKey: 'app.nav.inspiration', icon: Lightbulb },
  { to: '/shots', labelKey: 'app.nav.shots', icon: Aperture },
  { to: '/skills', labelKey: 'app.nav.skills', icon: Sparkles },
]

const settingsItem: NavItem = { to: '/settings', labelKey: 'app.nav.settings', icon: Settings2 }

const navClass
  = 'flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink'
const navActiveClass = 'bg-accent-soft text-accent-soft-foreground hover:bg-accent-soft hover:text-accent-soft-foreground'
</script>

<template>
  <aside class="flex w-58 shrink-0 flex-col border-r border-line bg-surface px-3 py-4">
    <div class="drag-region flex items-center gap-2.5 px-1.5 pb-5">
      <img :src="lampLogo" alt="" class="size-8 shrink-0 object-contain">
      <div class="leading-tight">
        <p class="text-[13.5px] font-semibold tracking-wide text-ink">
          {{ t('app.name') }}
        </p>
        <p class="text-[10.5px] tracking-[0.14em] text-muted uppercase">
          {{ t('app.tagline') }}
        </p>
      </div>
    </div>

    <nav class="flex flex-col gap-0.5">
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
    </nav>

    <RouterLink
      :to="settingsItem.to"
      class="mt-auto"
      :class="navClass"
      :active-class="navActiveClass"
    >
      <component :is="settingsItem.icon" class="size-4" :stroke-width="1.8" />
      {{ t(settingsItem.labelKey) }}
    </RouterLink>
  </aside>
</template>
