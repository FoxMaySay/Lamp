<script setup lang="ts">
/**
 * App shell: sidebar (hidden on immersive script pages), window header, routed view, command palette
 * and toast host.
 *
 * The ⌘K / Ctrl+K shortcut is registered once here so every page gets it for free.
 */

import AppSidebar from '@renderer/components/layout/AppSidebar.vue'
import CommandPalette from '@renderer/components/layout/CommandPalette.vue'
import TopBar from '@renderer/components/layout/TopBar.vue'
import Toaster from '@renderer/components/ui/Toaster.vue'
import { useRuntimeInfo } from '@renderer/composables/useRuntimeInfo'
import { TooltipProvider } from 'reka-ui'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const paletteOpen = ref(false)
const { load } = useRuntimeInfo()

const immersive = computed(() => route.meta.immersive === true)

function onKeydown(event: KeyboardEvent): void {
  const isPaletteShortcut = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k'
  if (!isPaletteShortcut) {
    return
  }
  event.preventDefault()
  paletteOpen.value = !paletteOpen.value
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  void load()
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <TooltipProvider :delay-duration="300">
    <div class="flex h-full w-full overflow-hidden bg-canvas text-ink">
      <AppSidebar v-if="!immersive" />
      <div class="flex min-w-0 flex-1 flex-col">
        <TopBar @open-command="paletteOpen = true" />
        <main class="min-h-0 flex-1">
          <RouterView />
        </main>
      </div>
      <CommandPalette v-model:open="paletteOpen" />
      <Toaster />
    </div>
  </TooltipProvider>
</template>
