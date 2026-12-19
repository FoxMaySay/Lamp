<script setup lang="ts">
/**
 * Workspace: the script library with search, grouping, sorting, layout switch, create and
 * optimistic card actions backed by the local IPC store.
 *
 * View, sort and keyword mirror the route query so refreshes and history navigation restore the
 * same list; the layout preference is stored separately under `lamp:workspace-layout`.
 */

import type { WorkspaceCounts, WorkspaceLayout, WorkspaceSort, WorkspaceView } from '@renderer/components/workspace/types'
import type { ScriptDto, ScriptListDto } from '@shared/types'
import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import Card from '@renderer/components/ui/Card.vue'
import EmptyState from '@renderer/components/ui/EmptyState.vue'
import {
  DEFAULT_WORKSPACE_LAYOUT,
  DEFAULT_WORKSPACE_SORT,
  DEFAULT_WORKSPACE_VIEW,
  parseWorkspaceLayout,
  parseWorkspaceSort,
  parseWorkspaceView,
} from '@renderer/components/workspace/types'
import WorkspaceCard from '@renderer/components/workspace/WorkspaceCard.vue'
import WorkspaceCreateDialog from '@renderer/components/workspace/WorkspaceCreateDialog.vue'
import WorkspaceDeleteDialog from '@renderer/components/workspace/WorkspaceDeleteDialog.vue'
import WorkspaceListRow from '@renderer/components/workspace/WorkspaceListRow.vue'
import WorkspaceRenameDialog from '@renderer/components/workspace/WorkspaceRenameDialog.vue'
import WorkspaceSkeleton from '@renderer/components/workspace/WorkspaceSkeleton.vue'
import WorkspaceToolbar from '@renderer/components/workspace/WorkspaceToolbar.vue'
import { useToast } from '@renderer/composables/useToast'
import { ApiError, call } from '@renderer/lib/api'
import { SCRIPT_NAME_MAX_LENGTH, SCRIPT_TRASH_RETENTION_DAYS } from '@shared/types'
import { useStorage } from '@vueuse/core'
import { Archive, FileText, Plus, RefreshCw, Search, Star, Trash2 } from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

type EmptyKind = 'fresh' | 'search' | 'starred' | 'archived' | 'trash'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const toast = useToast()

const scripts = ref<ScriptListDto[]>([])
const loading = ref(true)
const error = ref<string | null>(null)

const storedLayout = useStorage<string>('lamp:workspace-layout', DEFAULT_WORKSPACE_LAYOUT)
const layout = computed<WorkspaceLayout>({
  get: () => parseWorkspaceLayout(storedLayout.value),
  set: (value) => {
    storedLayout.value = value
  },
})

function queryValue(value: unknown): string {
  if (typeof value === 'string') {
    return value
  }
  if (Array.isArray(value) && typeof value[0] === 'string') {
    return value[0]
  }
  return ''
}

const view = ref<WorkspaceView>(parseWorkspaceView(route.query.view))
const sort = ref<WorkspaceSort>(parseWorkspaceSort(route.query.sort))
const searchQuery = ref(queryValue(route.query.q))

function normalizedRouteQuery(): { view: WorkspaceView, sort: WorkspaceSort, q: string } {
  return {
    view: parseWorkspaceView(route.query.view),
    sort: parseWorkspaceSort(route.query.sort),
    q: queryValue(route.query.q),
  }
}

function buildRouteQuery(): Record<string, string> {
  const next: Record<string, string> = {}
  if (view.value !== DEFAULT_WORKSPACE_VIEW) {
    next.view = view.value
  }
  if (sort.value !== DEFAULT_WORKSPACE_SORT) {
    next.sort = sort.value
  }
  if (searchQuery.value !== '') {
    next.q = searchQuery.value
  }
  return next
}

watch([view, sort, searchQuery], () => {
  const current = normalizedRouteQuery()
  if (
    current.view === view.value
    && current.sort === sort.value
    && current.q === searchQuery.value
  ) {
    return
  }
  void router.replace({
    query: buildRouteQuery(),
  })
})

watch(() => route.query, () => {
  const current = normalizedRouteQuery()
  if (current.view !== view.value) {
    view.value = current.view
  }
  if (current.sort !== sort.value) {
    sort.value = current.sort
  }
  if (current.q !== searchQuery.value) {
    searchQuery.value = current.q
  }
})

const counts = computed<WorkspaceCounts>(() => {
  const live = scripts.value.filter(script => script.deletedAt === null)
  const active = live.filter(script => script.archivedAt === null)
  return {
    all: active.length,
    starred: active.filter(script => script.isStarred).length,
    archived: live.filter(script => script.archivedAt !== null).length,
    trash: scripts.value.filter(script => script.deletedAt !== null).length,
  }
})

const numberFormat = computed(() => new Intl.NumberFormat(locale.value))

const visibleScripts = computed<ScriptListDto[]>(() => {
  const collator = new Intl.Collator(locale.value, { numeric: true, sensitivity: 'base' })
  const keyword = searchQuery.value.trim().normalize('NFKC').toLowerCase()
  const filtered = scripts.value.filter((script) => {
    if (view.value === 'trash') {
      if (script.deletedAt === null) {
        return false
      }
    }
    else {
      if (script.deletedAt !== null) {
        return false
      }
      if (view.value === 'archived') {
        if (script.archivedAt === null) {
          return false
        }
      }
      else {
        if (script.archivedAt !== null) {
          return false
        }
        if (view.value === 'starred' && !script.isStarred) {
          return false
        }
      }
    }
    if (keyword && !script.name.toLowerCase().includes(keyword)) {
      return false
    }
    return true
  })

  return filtered.sort((a, b) => {
    switch (sort.value) {
      case 'created':
        return b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)
      case 'nameAsc':
        return collator.compare(a.name, b.name) || b.updatedAt.localeCompare(a.updatedAt)
      case 'nameDesc':
        return collator.compare(b.name, a.name) || b.updatedAt.localeCompare(a.updatedAt)
      default:
        if (view.value === 'trash' && a.deletedAt !== null && b.deletedAt !== null) {
          return b.deletedAt.localeCompare(a.deletedAt) || b.id.localeCompare(a.id)
        }
        return b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id)
    }
  })
})

const emptyKind = computed<EmptyKind>(() => {
  if (searchQuery.value.trim() !== '') {
    return 'search'
  }
  if (view.value === 'starred') {
    return 'starred'
  }
  if (view.value === 'archived') {
    return 'archived'
  }
  if (view.value === 'trash') {
    return 'trash'
  }
  return 'fresh'
})

const emptyIcon = computed(() => {
  switch (emptyKind.value) {
    case 'search':
      return Search
    case 'starred':
      return Star
    case 'archived':
      return Archive
    case 'trash':
      return Trash2
    default:
      return FileText
  }
})

const emptyTitle = computed(() => emptyKind.value === 'fresh'
  ? t('workspace.empty.title')
  : t(`workspace.empty.${emptyKind.value}.title`))

const emptyDescription = computed(() => emptyKind.value === 'fresh'
  ? t('workspace.empty.description')
  : t(`workspace.empty.${emptyKind.value}.description`, { days: SCRIPT_TRASH_RETENTION_DAYS }))

const createOpen = ref(false)
const renameTarget = ref<ScriptListDto | null>(null)
const renameError = ref('')
const deleteTarget = ref<ScriptListDto | null>(null)
const purgeTarget = ref<ScriptListDto | null>(null)
const dialogError = ref('')
const busyIds = ref<Set<string>>(new Set())

function isBusy(id: string): boolean {
  return busyIds.value.has(id)
}

function setBusy(id: string, busy: boolean): void {
  const next = new Set(busyIds.value)
  if (busy) {
    next.add(id)
  }
  else {
    next.delete(id)
  }
  busyIds.value = next
}

function patchScript(id: string, patch: Partial<ScriptDto>): void {
  scripts.value = scripts.value.map(script => (script.id === id
    ? {
        ...script,
        ...patch,
      }
    : script))
}

function mergeScript(dto: ScriptDto): void {
  scripts.value = scripts.value.map(script => (script.id === dto.id
    ? {
        ...script,
        ...dto,
      }
    : script))
}

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    scripts.value = await call(window.api.scripts.list())
  }
  catch (cause) {
    error.value = cause instanceof Error
      ? cause.message
      : String(cause)
  }
  finally {
    loading.value = false
  }
}

function clearSearch(): void {
  searchQuery.value = ''
}

function openRename(script: ScriptListDto): void {
  renameError.value = ''
  renameTarget.value = script
}

function closeRename(): void {
  if (renameTarget.value && isBusy(renameTarget.value.id)) {
    return
  }
  renameTarget.value = null
  renameError.value = ''
}

function openDelete(script: ScriptListDto): void {
  dialogError.value = ''
  deleteTarget.value = script
}

function closeDelete(): void {
  if (deleteTarget.value && isBusy(deleteTarget.value.id)) {
    return
  }
  deleteTarget.value = null
  dialogError.value = ''
}

function openPurge(script: ScriptListDto): void {
  dialogError.value = ''
  purgeTarget.value = script
}

function closePurge(): void {
  if (purgeTarget.value && isBusy(purgeTarget.value.id)) {
    return
  }
  purgeTarget.value = null
  dialogError.value = ''
}

async function toggleStar(script: ScriptListDto): Promise<void> {
  if (isBusy(script.id)) {
    return
  }
  const snapshot = { ...script }
  const nextStarred = !snapshot.isStarred
  setBusy(script.id, true)
  patchScript(script.id, { isStarred: nextStarred })
  try {
    const updated = await call(window.api.scripts.update(script.id, { isStarred: nextStarred }))
    mergeScript(updated)
  }
  catch {
    patchScript(script.id, snapshot)
    toast.show({
      tone: 'error',
      title: t('workspace.toast.failed'),
    })
  }
  finally {
    setBusy(script.id, false)
  }
}

async function toggleArchive(script: ScriptListDto): Promise<void> {
  if (isBusy(script.id)) {
    return
  }
  const snapshot = { ...script }
  const nextArchived = snapshot.archivedAt === null
  setBusy(script.id, true)
  patchScript(script.id, {
    archivedAt: nextArchived
      ? new Date().toISOString()
      : null,
  })
  try {
    const updated = await call(window.api.scripts.update(script.id, { archived: nextArchived }))
    mergeScript(updated)
    toast.show({
      tone: 'success',
      title: nextArchived
        ? t('workspace.toast.archived')
        : t('workspace.toast.restored'),
    })
  }
  catch {
    patchScript(script.id, snapshot)
    toast.show({
      tone: 'error',
      title: t('workspace.toast.failed'),
    })
  }
  finally {
    setBusy(script.id, false)
  }
}

function renameFailureMessage(cause: unknown): string {
  if (cause instanceof ApiError) {
    switch (cause.name) {
      case 'SCRIPT_NAME_REQUIRED':
        return t('workspace.create.nameError.required')
      case 'SCRIPT_NAME_TOO_LONG':
        return t('workspace.create.nameError.tooLong', { max: SCRIPT_NAME_MAX_LENGTH })
      case 'SCRIPT_NAME_SYMBOLS_ONLY':
        return t('workspace.create.nameError.symbolsOnly')
      default:
        break
    }
  }
  return t('workspace.rename.error')
}

async function submitRename(name: string): Promise<void> {
  const target = renameTarget.value
  if (!target || isBusy(target.id)) {
    return
  }
  const snapshot = { ...target }
  renameError.value = ''
  setBusy(target.id, true)
  patchScript(target.id, { name })
  try {
    const updated = await call(window.api.scripts.update(target.id, { name }))
    mergeScript(updated)
    renameTarget.value = null
    toast.show({
      tone: 'success',
      title: t('workspace.toast.renamed'),
    })
  }
  catch (cause) {
    patchScript(target.id, snapshot)
    renameError.value = renameFailureMessage(cause)
  }
  finally {
    setBusy(target.id, false)
  }
}

async function confirmDelete(): Promise<void> {
  const target = deleteTarget.value
  if (!target || isBusy(target.id)) {
    return
  }
  setBusy(target.id, true)
  dialogError.value = ''
  try {
    const updated = await call(window.api.scripts.remove(target.id))
    mergeScript(updated)
    deleteTarget.value = null
    toast.show({
      tone: 'success',
      title: t('workspace.toast.trashed', { days: SCRIPT_TRASH_RETENTION_DAYS }),
    })
  }
  catch (cause) {
    if (cause instanceof ApiError && cause.name === 'SCRIPT_NOT_FOUND') {
      scripts.value = scripts.value.filter(script => script.id !== target.id)
      deleteTarget.value = null
      toast.show({
        tone: 'success',
        title: t('workspace.toast.trashed', { days: SCRIPT_TRASH_RETENTION_DAYS }),
      })
    }
    else {
      dialogError.value = t('workspace.delete.error')
    }
  }
  finally {
    setBusy(target.id, false)
  }
}

async function restoreFromTrash(script: ScriptListDto): Promise<void> {
  if (isBusy(script.id)) {
    return
  }
  setBusy(script.id, true)
  try {
    const updated = await call(window.api.scripts.restore(script.id))
    mergeScript(updated)
    toast.show({
      tone: 'success',
      title: t('workspace.toast.restoredFromTrash'),
    })
  }
  catch {
    toast.show({
      tone: 'error',
      title: t('workspace.toast.failed'),
    })
  }
  finally {
    setBusy(script.id, false)
  }
}

async function confirmPurge(): Promise<void> {
  const target = purgeTarget.value
  if (!target || isBusy(target.id)) {
    return
  }
  setBusy(target.id, true)
  dialogError.value = ''
  try {
    await call(window.api.scripts.purge(target.id))
    scripts.value = scripts.value.filter(script => script.id !== target.id)
    purgeTarget.value = null
    toast.show({
      tone: 'success',
      title: t('workspace.toast.purged'),
    })
  }
  catch (cause) {
    if (cause instanceof ApiError && cause.name === 'SCRIPT_NOT_FOUND') {
      scripts.value = scripts.value.filter(script => script.id !== target.id)
      purgeTarget.value = null
      toast.show({
        tone: 'success',
        title: t('workspace.toast.purged'),
      })
    }
    else {
      dialogError.value = t('workspace.delete.purgeError')
    }
  }
  finally {
    setBusy(target.id, false)
  }
}

function onCreated(script: ScriptDto): void {
  const item: ScriptListDto = {
    ...script,
    sceneCount: 0,
    scriptChars: 0,
  }
  scripts.value = [item, ...scripts.value]
  toast.show({
    tone: 'success',
    title: t('workspace.toast.created'),
  })
  void router.push(`/workbench/${script.id}`)
}

onMounted(() => {
  void load()
})
</script>

<template>
  <div class="h-full overflow-y-auto">
    <div class="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <section class="flex justify-end">
        <Button variant="primary" @click="createOpen = true">
          <Plus class="size-4" :stroke-width="1.8" />
          {{ t('workspace.newScript') }}
        </Button>
      </section>

      <WorkspaceSkeleton v-if="loading" :layout="layout" />

      <Alert
        v-else-if="error"
        tone="error"
        :title="t('workspace.loadError.title')"
        :message="t('workspace.loadError.message')"
      >
        <Button variant="outline" size="sm" class="mt-3" @click="load">
          <RefreshCw class="size-3.5" />
          {{ t('workspace.loadError.retry') }}
        </Button>
      </Alert>

      <template v-else>
        <WorkspaceToolbar
          v-model:query="searchQuery"
          v-model:view="view"
          v-model:sort="sort"
          v-model:layout="layout"
          :counts="counts"
        />

        <p v-if="searchQuery.trim()" class="text-[12px] text-muted">
          {{ t('workspace.resultCount', { count: numberFormat.format(visibleScripts.length) }) }}
        </p>

        <template v-if="visibleScripts.length > 0">
          <div
            v-if="layout === 'grid'"
            class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
          >
            <WorkspaceCard
              v-for="script in visibleScripts"
              :key="script.id"
              :script="script"
              :busy="isBusy(script.id)"
              @toggle-star="toggleStar(script)"
              @rename="openRename(script)"
              @toggle-archive="toggleArchive(script)"
              @remove="openDelete(script)"
              @restore="restoreFromTrash(script)"
              @purge="openPurge(script)"
            />
          </div>

          <Card v-else :padded="false" class="overflow-hidden">
            <ul class="divide-y divide-line">
              <WorkspaceListRow
                v-for="script in visibleScripts"
                :key="script.id"
                :script="script"
                :busy="isBusy(script.id)"
                @toggle-star="toggleStar(script)"
                @rename="openRename(script)"
                @toggle-archive="toggleArchive(script)"
                @remove="openDelete(script)"
                @restore="restoreFromTrash(script)"
                @purge="openPurge(script)"
              />
            </ul>
          </Card>
        </template>

        <EmptyState
          v-else
          :title="emptyTitle"
          :description="emptyDescription"
        >
          <template #icon>
            <component :is="emptyIcon" class="size-4" :stroke-width="1.8" />
          </template>
          <template #action>
            <Button
              v-if="emptyKind === 'search'"
              variant="outline"
              size="sm"
              @click="clearSearch"
            >
              {{ t('workspace.search.clear') }}
            </Button>
            <Button
              v-else-if="emptyKind === 'starred' || emptyKind === 'archived' || emptyKind === 'trash'"
              variant="outline"
              size="sm"
              @click="view = 'all'"
            >
              {{ t('workspace.empty.viewAll') }}
            </Button>
            <Button
              v-else
              variant="primary"
              size="sm"
              @click="createOpen = true"
            >
              <Plus class="size-3.5" :stroke-width="1.8" />
              {{ t('workspace.newScript') }}
            </Button>
          </template>
        </EmptyState>
      </template>
    </div>

    <WorkspaceCreateDialog
      v-model:open="createOpen"
      @created="onCreated"
    />

    <WorkspaceRenameDialog
      :open="renameTarget !== null"
      :initial-name="renameTarget?.name ?? ''"
      :loading="renameTarget !== null && isBusy(renameTarget.id)"
      :error="renameError"
      @update:open="(value) => { if (!value) closeRename() }"
      @submit="submitRename"
    />

    <WorkspaceDeleteDialog
      :open="deleteTarget !== null"
      mode="trash"
      :script-name="deleteTarget?.name ?? ''"
      :loading="deleteTarget !== null && isBusy(deleteTarget.id)"
      :error="dialogError"
      @update:open="(value) => { if (!value) closeDelete() }"
      @confirm="confirmDelete"
    />

    <WorkspaceDeleteDialog
      :open="purgeTarget !== null"
      mode="purge"
      :script-name="purgeTarget?.name ?? ''"
      :loading="purgeTarget !== null && isBusy(purgeTarget.id)"
      :error="dialogError"
      @update:open="(value) => { if (!value) closePurge() }"
      @confirm="confirmPurge"
    />
  </div>
</template>
