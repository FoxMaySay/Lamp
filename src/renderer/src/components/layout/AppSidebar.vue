<script setup lang="ts">
/**
 * Primary navigation: brand, the two work areas, and a quota block that marks its numbers as
 * sample data.
 */

import type { Component } from 'vue'
import Badge from '@renderer/components/ui/Badge.vue'
import { useRuntimeInfo } from '@renderer/composables/useRuntimeInfo'
import { Diamond, LibraryBig, Settings2, Sparkles } from 'lucide-vue-next'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

interface NavItem {
  to: string
  label: string
  icon: Component
}

const workItems: NavItem[] = [
  { to: '/studio', label: '创作台', icon: Sparkles },
  { to: '/library', label: '脚本库', icon: LibraryBig },
]

const systemItems: NavItem[] = [
  { to: '/settings', label: '设置', icon: Settings2 },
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
          工作区
        </p>
        <RouterLink
          v-for="item in workItems"
          :key="item.to"
          :to="item.to"
          :class="navClass"
          :active-class="navActiveClass"
        >
          <component :is="item.icon" class="size-4" :stroke-width="1.8" />
          {{ item.label }}
        </RouterLink>
      </div>

      <div class="space-y-0.5">
        <p class="px-2.5 pb-1 text-[10.5px] font-medium tracking-[0.12em] text-muted uppercase">
          系统
        </p>
        <RouterLink
          v-for="item in systemItems"
          :key="item.to"
          :to="item.to"
          :class="navClass"
          :active-class="navActiveClass"
        >
          <component :is="item.icon" class="size-4" :stroke-width="1.8" />
          {{ item.label }}
        </RouterLink>
      </div>
    </nav>

    <div class="mt-auto space-y-3 pt-6">
      <div class="rounded-lg border border-line bg-surface-2 p-3">
        <div class="flex items-center justify-between gap-2">
          <p class="text-[11px] tracking-wide text-muted">
            本月生成
          </p>
          <Badge variant="sample">
            示例
          </Badge>
        </div>
        <p class="mt-1 font-display text-2xl leading-none text-ink">
          128<span class="ml-1 font-sans text-[11px] text-muted">集</span>
        </p>
        <div class="mt-2.5 h-1 overflow-hidden rounded-full bg-surface-3">
          <div class="h-full w-[64%] rounded-full bg-accent" />
        </div>
        <p class="mt-1.5 text-[11px] text-muted">
          剩余 72 集额度
        </p>
      </div>

      <div class="flex items-center gap-2 px-1 text-[11px] text-muted">
        <span class="size-1.5 rounded-full bg-accent" />
        Electron {{ electronVersion }}
      </div>
    </div>
  </aside>
</template>
