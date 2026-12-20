<script setup lang="ts">
/**
 * Left column of the screenplay workbench: back link, page navigation and the scene board.
 */

import type { Component } from 'vue'
import Button from '@renderer/components/ui/Button.vue'
import { useScriptDetail } from '@renderer/composables/useScriptDetail'
import { ArrowLeft, BookOpen, Clapperboard, Film, House, ListTree, MapPin, PenLine, Users } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import WorkbenchSceneBoard from './WorkbenchSceneBoard.vue'

interface NavItem {
  name: string
  labelKey: string
  icon: Component
  path: string
  matchNested?: boolean
}

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { scriptId } = useScriptDetail()

const navItems = computed<NavItem[]>(() => {
  const base = `/workbench/${scriptId.value}`
  return [
    {
      name: 'workbench-home',
      labelKey: 'script.shell.sidebar.home',
      icon: House,
      path: base,
    },
    {
      name: 'workbench-write',
      labelKey: 'script.shell.sidebar.write',
      icon: PenLine,
      path: `${base}/write`,
    },
    {
      name: 'workbench-worldview',
      labelKey: 'script.shell.sidebar.worldview',
      icon: BookOpen,
      path: `${base}/worldview`,
    },
    {
      name: 'workbench-outline',
      labelKey: 'script.shell.sidebar.outline',
      icon: ListTree,
      path: `${base}/outline`,
    },
    {
      name: 'workbench-characters',
      labelKey: 'script.shell.sidebar.characters',
      icon: Users,
      path: `${base}/characters`,
      matchNested: true,
    },
    {
      name: 'workbench-locations',
      labelKey: 'script.shell.sidebar.locations',
      icon: MapPin,
      path: `${base}/locations`,
    },
    {
      name: 'workbench-storyboard',
      labelKey: 'script.shell.sidebar.storyboard',
      icon: Film,
      path: `${base}/storyboard`,
    },
    {
      name: 'workbench-scenes',
      labelKey: 'script.shell.sidebar.scenes',
      icon: Clapperboard,
      path: `${base}/scenes`,
    },
  ]
})

const navClass
  = 'flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13px] text-ink-soft transition-colors hover:bg-fill hover:text-ink'
const navActiveClass = 'bg-accent-soft text-accent-soft-foreground hover:bg-accent-soft hover:text-accent-soft-foreground'

function isActive(item: NavItem): boolean {
  return route.name === item.name
    || (item.matchNested === true && route.path.startsWith(`${item.path}/`))
}

function backToWorkspace(): void {
  void router.push('/workspace')
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <Button
      variant="tertiary"
      size="sm"
      class="w-fit gap-1.5 px-2"
      @click="backToWorkspace"
    >
      <ArrowLeft class="size-3.5" :stroke-width="1.8" />
      {{ t('script.shell.common.backToWorkspace') }}
    </Button>

    <nav class="mt-4 flex flex-col gap-0.5" :aria-label="t('script.shell.sidebar.navAriaLabel')">
      <RouterLink
        v-for="item in navItems"
        :key="item.name"
        :to="item.path"
        :class="isActive(item) ? [navClass, navActiveClass] : navClass"
        :aria-current="isActive(item) ? 'page' : undefined"
      >
        <component :is="item.icon" class="size-4 shrink-0" :stroke-width="1.8" />
        {{ t(item.labelKey) }}
      </RouterLink>
    </nav>

    <WorkbenchSceneBoard />
  </div>
</template>
