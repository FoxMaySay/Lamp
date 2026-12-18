<script setup lang="ts">
/**
 * Editor toolbar: one click switches the active block format or appends one when no block is active.
 *
 * Shares its option set with the Tab popover. Visible formats are chosen by measuring hidden probe
 * buttons against the container width, folding the tail into "More formats" only when they do not fit.
 */

import type { ScriptBlockType } from '@shared/types'
import Button from '@renderer/components/ui/Button.vue'
import { SCRIPT_BLOCK_ICONS, scriptBlockLabelKey } from '@renderer/utils/script-block-meta'
import { layoutToolbar } from '@renderer/utils/toolbar-fit'
import { SCRIPT_BLOCK_TYPES } from '@shared/types'
import { useElementSize, useMediaQuery } from '@vueuse/core'
import { ChevronDown, Ellipsis } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  activeType: ScriptBlockType | null
}>()

const emit = defineEmits<{
  select: [type: ScriptBlockType]
  more: [rect: DOMRect]
}>()

const { t } = useI18n()

const GAP = 6
const FALLBACK_VISIBLE = 6

const root = ref<HTMLElement | null>(null)
const probe = ref<HTMLElement | null>(null)
const { width: availableWidth } = useElementSize(root)
const hasLabel = useMediaQuery('(min-width: 640px)')
const hasHint = useMediaQuery('(min-width: 1024px)')

const metrics = ref<{ label: number, items: number[], more: number, hint: number } | null>(null)

function readMetrics(): void {
  const row = probe.value
  if (!row) {
    return
  }

  const rect = (node: Element | null): number => node?.getBoundingClientRect().width ?? 0
  const items = Array.from(row.querySelectorAll<HTMLElement>('[data-probe="item"]'), node => rect(node))
  if (items.length !== SCRIPT_BLOCK_TYPES.length) {
    return
  }

  metrics.value = {
    label: rect(row.querySelector('[data-probe="label"]')),
    items,
    more: rect(row.querySelector('[data-probe="more"]')),
    hint: rect(row.querySelector('[data-probe="hint"]')),
  }
}

let probeObserver: ResizeObserver | null = null

onMounted(() => {
  const row = probe.value
  if (!row) {
    return
  }
  readMetrics()
  probeObserver = new ResizeObserver(() => readMetrics())
  for (const node of Array.from(row.children)) {
    probeObserver.observe(node)
  }
})

onBeforeUnmount(() => {
  probeObserver?.disconnect()
  probeObserver = null
})

const layout = computed(() => {
  const measured = metrics.value
  const width = availableWidth.value
  if (!measured || width <= 0) {
    return { visible: FALLBACK_VISIBLE, showMore: true, showHint: false }
  }

  return layoutToolbar(
    {
      available: width,
      label: measured.label,
      items: measured.items,
      more: measured.more,
      hint: measured.hint,
      gap: GAP,
    },
    { withLabel: hasLabel.value, withHint: hasHint.value },
  )
})

const visibleItems = computed(() => SCRIPT_BLOCK_TYPES.slice(0, layout.value.visible))

const extraActive = computed(() => {
  const type = props.activeType
  if (!type || visibleItems.value.includes(type)) {
    return null
  }
  return type
})

function openMore(event: MouseEvent): void {
  emit('more', (event.currentTarget as HTMLElement).getBoundingClientRect())
}
</script>

<template>
  <div ref="root" class="relative flex flex-nowrap items-center gap-1.5">
    <span class="hidden shrink-0 text-[10.5px] font-medium tracking-[0.12em] text-muted uppercase sm:inline">
      {{ t('script.editor.toolbar.formatLabel') }}
    </span>
    <Button
      v-for="(type, index) in visibleItems"
      :key="type"
      :variant="type === props.activeType ? 'primary' : 'outline'"
      size="sm"
      class="shrink-0 gap-1.5 px-2.5"
      :class="type === props.activeType ? 'border border-transparent' : ''"
      :aria-pressed="type === props.activeType"
      @click="emit('select', type)"
    >
      <component
        :is="SCRIPT_BLOCK_ICONS[type]"
        class="size-3.5 shrink-0"
        :class="type === props.activeType ? 'text-accent-ink' : 'text-muted'"
        :stroke-width="1.8"
        aria-hidden="true"
      />
      <span>{{ t(scriptBlockLabelKey(type)) }}</span>
      <span
        class="font-mono text-[10.5px]"
        :class="type === props.activeType ? 'text-accent-ink opacity-60' : 'text-muted'"
      >{{ index + 1 }}</span>
    </Button>
    <Button
      v-if="layout.showMore"
      :variant="extraActive ? 'secondary' : 'outline'"
      size="sm"
      class="shrink-0 gap-1.5 px-2.5"
      :class="extraActive ? 'border border-transparent' : 'border-dashed'"
      @click="openMore"
    >
      <component
        :is="extraActive ? SCRIPT_BLOCK_ICONS[extraActive] : Ellipsis"
        class="size-3.5 shrink-0"
        :class="extraActive ? 'text-ink-soft' : 'text-muted'"
        :stroke-width="1.8"
        aria-hidden="true"
      />
      <span>{{ extraActive ? t(scriptBlockLabelKey(extraActive)) : t('script.editor.toolbar.moreFormats') }}</span>
      <ChevronDown
        v-if="extraActive"
        class="size-3 shrink-0 text-muted"
        :stroke-width="1.8"
        aria-hidden="true"
      />
    </Button>
    <span v-if="layout.showHint" class="ml-auto shrink-0 text-[11.5px] text-muted">
      {{ t('script.editor.toolbar.keyboardHint') }}
    </span>

    <div
      ref="probe"
      aria-hidden="true"
      class="pointer-events-none absolute top-0 left-0 flex h-0 w-0 items-center gap-1.5 overflow-hidden opacity-0"
    >
      <span data-probe="label" class="shrink-0 text-[10.5px] font-medium tracking-[0.12em] text-muted uppercase">
        {{ t('script.editor.toolbar.formatLabel') }}
      </span>
      <Button
        v-for="(type, index) in SCRIPT_BLOCK_TYPES"
        :key="type"
        variant="outline"
        size="sm"
        tabindex="-1"
        data-probe="item"
        class="pointer-events-none shrink-0 gap-1.5 px-2.5"
      >
        <component :is="SCRIPT_BLOCK_ICONS[type]" class="size-3.5 shrink-0" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ t(scriptBlockLabelKey(type)) }}</span>
        <span class="font-mono text-[10.5px]">{{ index + 1 }}</span>
      </Button>
      <Button
        variant="outline"
        size="sm"
        tabindex="-1"
        data-probe="more"
        class="pointer-events-none shrink-0 gap-1.5 border-dashed px-2.5"
      >
        <Ellipsis class="size-3.5 shrink-0" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ t('script.editor.toolbar.moreFormats') }}</span>
      </Button>
      <span data-probe="hint" class="shrink-0 text-[11.5px] text-muted">
        {{ t('script.editor.toolbar.keyboardHint') }}
      </span>
    </div>
  </div>
</template>
