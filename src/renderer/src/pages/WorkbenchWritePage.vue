<script setup lang="ts">
/**
 * Writing page placeholder for the workbench shell.
 *
 * The block editor lands in the next phase; until then this page keeps the route reachable, exposes
 * the writing settings trigger and explains where the rest of the script can be edited.
 */

import Button from '@renderer/components/ui/Button.vue'
import { useScriptSettingsPanel } from '@renderer/composables/useScriptSettingsPanel'
import { Settings2 } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const settingsOpen = useScriptSettingsPanel()
</script>

<template>
  <div class="mx-auto flex max-w-3xl flex-col gap-6 px-8 py-8">
    <section class="flex flex-wrap items-start justify-between gap-4">
      <div class="min-w-0">
        <p class="text-[11px] tracking-[0.16em] text-accent uppercase">
          {{ t('script.shell.sidebar.write') }}
        </p>
        <h1 class="mt-2 font-display text-[30px] leading-tight text-ink">
          {{ t('script.shell.write.placeholderTitle') }}
        </h1>
        <p class="mt-1.5 max-w-xl text-[13px] leading-6 text-muted">
          {{ t('script.shell.write.placeholderDescription') }}
        </p>
      </div>
      <Button
        variant="outline"
        size="sm"
        :aria-label="t('script.shell.write.settingsAriaLabel')"
        @click="settingsOpen = true"
      >
        <Settings2 class="size-3.5" :stroke-width="1.8" />
        {{ t('script.shell.write.settings') }}
      </Button>
    </section>
  </div>
</template>
