<script setup lang="ts">
/**
 * Validated draft card shared by the upload and create tabs: shows the parsed metadata, an
 * install action and the clear/close action, and opens the detail drawer on click.
 */

import type { SkillDraft } from './types'
import Button from '@renderer/components/ui/Button.vue'
import { CircleCheck, Loader2 } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  draft: SkillDraft
  installLabel: string
  operating: boolean
}>()

const emit = defineEmits<{
  open: [draft: SkillDraft]
  install: [draft: SkillDraft]
  clear: [draft: SkillDraft]
}>()

const { t } = useI18n()
</script>

<template>
  <div
    role="button"
    tabindex="0"
    class="cursor-pointer rounded-xl border border-line bg-surface p-3.5 transition-colors outline-none hover:border-line-strong hover:bg-surface-2/60 focus-visible:ring-2 focus-visible:ring-accent"
    @click="emit('open', props.draft)"
    @keydown.enter.prevent="emit('open', props.draft)"
    @keydown.space.prevent="emit('open', props.draft)"
  >
    <div class="flex items-center gap-2.5">
      <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-soft-foreground">
        <CircleCheck class="size-[18px]" :stroke-width="1.8" />
      </span>
      <div class="min-w-0 flex-1">
        <p class="truncate text-[13.5px] font-semibold text-ink">
          {{ props.draft.name }}
        </p>
        <p class="truncate text-[11.5px] text-muted">
          {{ t('app.skills.draft.ready') }}
        </p>
      </div>
    </div>

    <p class="mt-2.5 line-clamp-2 text-[12px] leading-5 text-muted">
      {{ props.draft.description }}
    </p>

    <div class="mt-3 flex items-center gap-2">
      <Button
        variant="primary"
        size="sm"
        class="flex-1"
        :disabled="props.operating"
        @click.stop="emit('install', props.draft)"
      >
        <Loader2 v-if="props.operating" class="size-3.5 animate-spin" />
        {{ props.installLabel }}
      </Button>
      <Button variant="outline" size="sm" @click.stop="emit('clear', props.draft)">
        {{ props.draft.kind === 'upload' ? t('app.skills.draft.clearUpload') : t('app.skills.draft.close') }}
      </Button>
    </div>
  </div>
</template>
