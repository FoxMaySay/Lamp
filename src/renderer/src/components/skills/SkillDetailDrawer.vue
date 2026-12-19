<script setup lang="ts">
/**
 * Right-side detail drawer for a skill: installed skill, catalog entry or validated draft.
 *
 * Built on the reka-ui Dialog primitive (focus trap, Escape to close) styled as a slide-over; the
 * body shows metadata rows, a read-only Markdown preview and the context actions.
 */

import type { SkillCatalogEntryDto, SkillDto } from '@shared/types'
import type { SkillDetailTarget, SkillDraft } from './types'
import Button from '@renderer/components/ui/Button.vue'
import { formatDateTime } from '@renderer/lib/format'
import { Loader2, Trash2, X } from 'lucide-vue-next'
import {
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  target: SkillDetailTarget | null
  operating: boolean
}>()

const emit = defineEmits<{
  close: []
  toggle: [skill: SkillDto, enabled: boolean]
  remove: [skill: SkillDto]
  installCatalog: [item: SkillCatalogEntryDto]
  installDraft: [draft: SkillDraft]
  clearDraft: [draft: SkillDraft]
}>()

const { t, locale } = useI18n()

const title = computed(() => {
  const target = props.target
  if (!target) {
    return ''
  }
  if (target.type === 'installed') {
    return target.skill.name
  }
  if (target.type === 'catalog') {
    return target.item.name
  }
  return target.draft.name
})

const description = computed(() => {
  const target = props.target
  if (!target) {
    return ''
  }
  if (target.type === 'installed') {
    return target.skill.description || t('app.skills.installed.noDescription')
  }
  if (target.type === 'catalog') {
    return target.item.description
  }
  return target.draft.description || t('app.skills.installed.noDescription')
})

interface Pill {
  text: string
  tone: 'accent' | 'muted'
}

const pills = computed<Pill[]>(() => {
  const target = props.target
  if (!target) {
    return []
  }
  if (target.type === 'installed') {
    const skill = target.skill
    const items: Pill[] = [
      {
        text: skill.enabled
          ? t('app.skills.installed.enabled')
          : t('app.skills.installed.disabled'),
        tone: skill.enabled ? 'accent' : 'muted',
      },
      {
        text: t(`app.skills.categories.${skill.category}`),
        tone: 'muted',
      },
      {
        text: t(`app.skills.detail.sources.${skill.source}`),
        tone: 'muted',
      },
    ]
    if (skill.isCore) {
      items.push({
        text: t('app.skills.installed.core'),
        tone: 'accent',
      })
    }
    if (skill.aiExposed) {
      items.push({
        text: t('app.skills.detail.aiExposed'),
        tone: 'accent',
      })
    }
    if (skill.aiPinned) {
      items.push({
        text: t('app.skills.detail.aiPinned'),
        tone: 'accent',
      })
    }
    return items
  }
  if (target.type === 'catalog') {
    const item = target.item
    const items: Pill[] = [
      {
        text: item.installed
          ? t('app.skills.browse.installed')
          : t('app.skills.browse.notInstalled'),
        tone: item.installed ? 'accent' : 'muted',
      },
      {
        text: t(`app.skills.categories.${item.category}`),
        tone: 'muted',
      },
    ]
    for (const tag of item.tags.slice(0, 3)) {
      items.push({ text: tag, tone: 'muted' })
    }
    return items
  }
  const draft = target.draft
  return [
    {
      text: t('app.skills.detail.validationValid'),
      tone: 'accent',
    },
    {
      text: t(`app.skills.categories.${draft.category}`),
      tone: 'muted',
    },
    {
      text: draft.kind === 'upload'
        ? t('app.skills.detail.sources.imported')
        : t('app.skills.detail.sources.created'),
      tone: 'muted',
    },
  ]
})

const infoRows = computed<{ label: string, value: string }[]>(() => {
  const target = props.target
  if (!target) {
    return []
  }
  if (target.type === 'installed') {
    const skill = target.skill
    return [
      {
        label: t('app.skills.detail.source'),
        value: t(`app.skills.detail.sources.${skill.source}`),
      },
      {
        label: t('app.skills.detail.category'),
        value: t(`app.skills.categories.${skill.category}`),
      },
      {
        label: t('app.skills.detail.handle'),
        value: `/${skill.handle}`,
      },
      {
        label: t('app.skills.detail.invocation'),
        value: t(`app.skills.detail.invocations.${skill.invocation}`),
      },
      {
        label: t('app.skills.detail.hash'),
        value: skill.contentHash.slice(0, 12),
      },
      {
        label: t('app.skills.detail.updated'),
        value: formatDateTime(skill.updatedAt, locale.value),
      },
    ]
  }
  if (target.type === 'catalog') {
    const item = target.item
    return [
      {
        label: t('app.skills.detail.source'),
        value: t('app.skills.detail.sources.builtin'),
      },
      {
        label: t('app.skills.detail.category'),
        value: t(`app.skills.categories.${item.category}`),
      },
      {
        label: t('app.skills.detail.metadata'),
        value: item.tags.join(' · ') || '—',
      },
    ]
  }
  const draft = target.draft
  return [
    {
      label: t('app.skills.detail.source'),
      value: draft.fileName
        ? `${t('app.skills.detail.sources.imported')} · ${draft.fileName}`
        : t('app.skills.detail.sources.created'),
    },
    {
      label: t('app.skills.detail.category'),
      value: t(`app.skills.categories.${draft.category}`),
    },
    {
      label: t('app.skills.detail.validation'),
      value: t('app.skills.detail.validationValid'),
    },
  ]
})

const previewLines = computed(() => {
  const target = props.target
  if (!target) {
    return []
  }
  const content = target.type === 'installed'
    ? target.skill.content
    : target.type === 'catalog'
      ? target.item.content
      : target.draft.content
  return (content || '—').split('\n').slice(0, 80)
})

function lineClass(line: string): string {
  if (line.startsWith('#')) {
    return 'text-[13px] font-semibold text-ink'
  }
  if (!line.trim()) {
    return 'h-1.5'
  }
  return 'text-[12px] leading-5 text-ink-soft'
}

function onOpenChange(value: boolean): void {
  if (!value) {
    emit('close')
  }
}
</script>

<template>
  <DialogRoot :open="Boolean(props.target)" @update:open="onOpenChange">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-40 bg-backdrop backdrop-blur-[2px] data-[state=open]:animate-fade-in" />
      <DialogContent
        class="fixed inset-y-0 right-0 z-50 flex w-[min(480px,92vw)] flex-col border-l border-line bg-surface shadow-overlay outline-none data-[state=open]:animate-slide-in"
      >
        <header class="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div class="min-w-0 flex-1">
            <DialogTitle class="truncate font-display text-[19px] leading-tight text-ink">
              {{ title }}
            </DialogTitle>
            <DialogDescription class="sr-only">
              {{ description }}
            </DialogDescription>
          </div>
          <button
            type="button"
            class="-mt-0.5 grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-muted transition-colors hover:bg-fill hover:text-ink"
            :aria-label="t('app.skills.detail.close')"
            @click="emit('close')"
          >
            <X class="size-4" :stroke-width="1.8" />
          </button>
        </header>

        <div v-if="props.target" class="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-5 py-4">
          <p class="text-[13px] leading-6 text-muted">
            {{ description }}
          </p>

          <div class="flex flex-wrap items-center gap-1.5">
            <span
              v-for="pill in pills"
              :key="pill.text"
              class="inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10.5px] leading-4"
              :class="
                pill.tone === 'accent'
                  ? 'border-accent/30 bg-accent-soft text-accent-soft-foreground'
                  : 'border-line bg-surface-2 text-muted'
              "
            >
              {{ pill.text }}
            </span>
          </div>

          <dl class="grid grid-cols-[92px_minmax(0,1fr)] gap-x-3 gap-y-1.5">
            <template v-for="row in infoRows" :key="row.label">
              <dt class="truncate text-[12px] text-muted">
                {{ row.label }}
              </dt>
              <dd class="truncate text-[12px] text-ink">
                {{ row.value || '—' }}
              </dd>
            </template>
          </dl>

          <div class="flex max-h-80 min-h-[160px] flex-col gap-1 overflow-y-auto rounded-xl border border-line bg-surface-2/60 p-3.5">
            <p class="mb-1 text-[12px] font-semibold text-ink">
              {{ t('app.skills.detail.content') }}
            </p>
            <span
              v-for="(line, index) in previewLines"
              :key="index"
              class="break-words whitespace-pre-wrap"
              :class="lineClass(line)"
            >
              {{ line || ' ' }}
            </span>
          </div>

          <p
            v-if="props.target.type === 'installed' && props.target.skill.isCore"
            class="text-[11.5px] leading-5 text-muted"
          >
            {{ t('app.skills.detail.coreLocked') }}
          </p>

          <div class="flex flex-wrap items-center gap-2 pt-0.5">
            <template v-if="props.target.type === 'installed'">
              <Button
                variant="primary"
                size="sm"
                :disabled="props.operating || props.target.skill.isCore"
                @click="props.target && emit('toggle', props.target.skill, !props.target.skill.enabled)"
              >
                <Loader2 v-if="props.operating" class="size-3.5 animate-spin" />
                {{
                  props.target.skill.enabled
                    ? t('app.skills.detail.disable')
                    : t('app.skills.detail.enable')
                }}
              </Button>
              <Button
                variant="outline"
                size="sm"
                class="text-danger hover:text-danger"
                :disabled="props.operating || props.target.skill.isCore"
                @click="props.target && emit('remove', props.target.skill)"
              >
                <Trash2 class="size-3.5" :stroke-width="1.8" />
                {{ t('app.skills.detail.uninstall') }}
              </Button>
            </template>

            <template v-else-if="props.target.type === 'catalog'">
              <Button
                :variant="props.target.item.installed ? 'secondary' : 'primary'"
                size="sm"
                :disabled="props.operating || props.target.item.installed"
                @click="props.target && emit('installCatalog', props.target.item)"
              >
                <Loader2 v-if="props.operating" class="size-3.5 animate-spin" />
                {{
                  props.target.item.installed
                    ? t('app.skills.detail.installed')
                    : t('app.skills.detail.install')
                }}
              </Button>
            </template>

            <template v-else>
              <Button
                variant="primary"
                size="sm"
                :disabled="props.operating"
                @click="props.target && emit('installDraft', props.target.draft)"
              >
                <Loader2 v-if="props.operating" class="size-3.5 animate-spin" />
                {{
                  props.target.draft.kind === 'upload'
                    ? t('app.skills.draft.installUpload')
                    : t('app.skills.draft.installCreated')
                }}
              </Button>
              <Button
                variant="outline"
                size="sm"
                @click="props.target && emit('clearDraft', props.target.draft)"
              >
                {{
                  props.target.draft.kind === 'upload'
                    ? t('app.skills.draft.clearUpload')
                    : t('app.skills.draft.close')
                }}
              </Button>
            </template>
          </div>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
