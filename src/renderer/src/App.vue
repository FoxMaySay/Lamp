<script setup lang="ts">
/**
 * Single-page shell: header, empty task state and the runtime facts read through the preload bridge.
 */

import type { AppInfo } from '@shared/types'
import { Feather } from 'lucide-vue-next'
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const info = ref<AppInfo | null>(null)

onMounted(async () => {
  const result = await window.api.info()
  if (result.ok) {
    info.value = result.data
  }
})
</script>

<template>
  <main class="min-h-screen bg-zinc-50 text-zinc-900">
    <div class="mx-auto flex min-h-screen max-w-xl flex-col px-6 py-10">
      <header class="flex items-center gap-3">
        <span class="grid size-10 place-items-center rounded-xl bg-zinc-900 text-white">
          <Feather :size="20" />
        </span>
        <div>
          <h1 class="text-lg font-semibold tracking-tight">
            Quill
          </h1>
          <p class="text-sm text-zinc-500">
            {{ t('app.tagline') }}
          </p>
        </div>
      </header>

      <section class="mt-10 flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-300 bg-white px-6 py-16 text-center">
        <Feather :size="28" class="text-zinc-300" />
        <h2 class="mt-4 text-base font-medium">
          {{ t('empty.title') }}
        </h2>
        <p class="mt-1 max-w-xs text-sm text-zinc-500">
          {{ t('empty.description') }}
        </p>
      </section>

      <footer v-if="info" class="mt-6 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
        <span>Quill {{ info.version }}</span>
        <span>Electron {{ info.versions.electron }}</span>
        <span>Chrome {{ info.versions.chrome }}</span>
        <span>Node {{ info.versions.node }}</span>
      </footer>
    </div>
  </main>
</template>
