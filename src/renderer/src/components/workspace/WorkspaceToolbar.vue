<script setup lang="ts">
/**
 * Workspace toolbar: search, sort select, view tabs and grid/list switch.
 *
 * `/` and Ctrl/Cmd+K focus the search field while this page is mounted; the capture-phase handler
 * stops the shell palette shortcut on this route only.
 */

import type { WorkspaceCounts, WorkspaceLayout, WorkspaceSort, WorkspaceView } from './types'
import IconButton from '@renderer/components/ui/IconButton.vue'
import Input from '@renderer/components/ui/Input.vue'
import SegmentedControl from '@renderer/components/ui/SegmentedControl.vue'
import Select from '@renderer/components/ui/Select.vue'
import { LayoutGrid, List, Search, X } from 'lucide-vue-next'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { parseWorkspaceSort, parseWorkspaceView } from './types'

const props = defineProps<{
  counts: WorkspaceCounts
}>()

const query = defineModel<string>('query', { required: true })
const view = defineModel<WorkspaceView>('view', { required: true })
const sort = defineModel<WorkspaceSort>('sort', { required: true })
const layout = defineModel<WorkspaceLayout>('layout', { required: true })

const { t, locale } = useI18n()
const searchInput = ref<InstanceType<typeof Input> | null>(null)

const numberFormat = computed(() => new Intl.NumberFormat(locale.value))

const viewOptions = computed(() => [
  { value: 'all', label: `${t('workspace.view.all')} ${numberFormat.value.format(props.counts.all)}` },
  { value: 'starred', label: `${t('workspace.view.starred')} ${numberFormat.value.format(props.counts.starred)}` },
  { value: 'archived', label: `${t('workspace.view.archived')} ${numberFormat.value.format(props.counts.archived)}` },
  { value: 'trash', label: `${t('workspace.view.trash')} ${numberFormat.value.format(props.counts.trash)}` },
])

const sortOptions = computed(() => [
  {
    value: 'updated',
    label: t('workspace.sort.updated'),
  },
  {
    value: 'created',
    label: t('workspace.sort.created'),
  },
  {
    value: 'nameAsc',
    label: t('workspace.sort.nameAsc'),
  },
  {
    value: 'nameDesc',
    label: t('workspace.sort.nameDesc'),
  },
])

const viewModel = computed({
  get: () => view.value,
  set: (value: string | undefined) => {
    view.value = parseWorkspaceView(value)
  },
})

const sortModel = computed({
  get: () => sort.value,
  set: (value: string | undefined) => {
    sort.value = parseWorkspaceSort(value)
  },
})

function focusSearch(): void {
  searchInput.value?.focus()
}

function clearSearch(): void {
  query.value = ''
  focusSearch()
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false
  }
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable
}

function onKeydown(event: KeyboardEvent): void {
  const searchShortcut = (event.metaKey || event.ctrlKey)
    && !event.altKey
    && !event.shiftKey
    && event.key.toLowerCase() === 'k'
  if (searchShortcut) {
    event.preventDefault()
    event.stopImmediatePropagation()
    focusSearch()
    return
  }
  if (event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey && !isEditableTarget(event.target)) {
    event.preventDefault()
    focusSearch()
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown, true)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown, true)
})
</script>

<template>
  <div class="flex flex-wrap items-center gap-3">
    <div class="relative min-w-0 flex-1 basis-60">
      <Search
        class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
        :stroke-width="1.8"
      />
      <Input
        ref="searchInput"
        v-model="query"
        type="text"
        class="pr-9 pl-9"
        :placeholder="t('workspace.search.placeholder')"
        :aria-label="t('workspace.search.ariaLabel')"
      />
      <button
        v-if="query"
        type="button"
        class="absolute top-1/2 right-2 grid size-6 -translate-y-1/2 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-fill hover:text-ink"
        :aria-label="t('workspace.search.clear')"
        @click="clearSearch"
      >
        <X class="size-3.5" :stroke-width="1.8" />
      </button>
    </div>

    <div class="w-36 shrink-0">
      <Select
        v-model="sortModel"
        :options="sortOptions"
        :aria-label="t('workspace.sort.label')"
        :placeholder="t('workspace.sort.label')"
      />
    </div>

    <SegmentedControl
      v-model="viewModel"
      :options="viewOptions"
      :aria-label="t('workspace.view.ariaLabel')"
    />

    <div class="flex shrink-0 items-center gap-1">
      <IconButton
        :label="t('workspace.layout.grid')"
        :pressed="layout === 'grid'"
        :variant="layout === 'grid' ? 'secondary' : 'ghost'"
        @click="layout = 'grid'"
      >
        <LayoutGrid class="size-4" :stroke-width="1.8" />
      </IconButton>
      <IconButton
        :label="t('workspace.layout.list')"
        :pressed="layout === 'list'"
        :variant="layout === 'list' ? 'secondary' : 'ghost'"
        @click="layout = 'list'"
      >
        <List class="size-4" :stroke-width="1.8" />
      </IconButton>
    </div>
  </div>
</template>
