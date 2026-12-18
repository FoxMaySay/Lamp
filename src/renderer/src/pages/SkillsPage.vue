<script setup lang="ts">
/**
 * Skills library page: installed skills on the left, the browse/upload/create workspace on the
 * right, and a detail drawer for installed skills, catalog entries and validated drafts.
 *
 * Everything is local: the catalog is bundled, uploads are parsed in the renderer and persisted
 * through the local SQLite store via IPC.
 */

import type { SkillDetailTarget, SkillDraft, SkillDraftKind } from '@renderer/components/skills/types'
import type { SkillCatalogEntryDto, SkillDto } from '@shared/types'
import SkillDetailDrawer from '@renderer/components/skills/SkillDetailDrawer.vue'
import SkillsBrowsePanel from '@renderer/components/skills/SkillsBrowsePanel.vue'
import SkillsCreatePanel from '@renderer/components/skills/SkillsCreatePanel.vue'
import SkillsInstalledPanel from '@renderer/components/skills/SkillsInstalledPanel.vue'
import SkillsUploadPanel from '@renderer/components/skills/SkillsUploadPanel.vue'
import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import ConfirmDialog from '@renderer/components/ui/ConfirmDialog.vue'
import { useSkillsLibrary } from '@renderer/composables/useSkillsLibrary'
import { useToast } from '@renderer/composables/useToast'
import { RefreshCw } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

type WorkspaceTab = 'browse' | 'upload' | 'create'

const { t } = useI18n()
const toast = useToast()
const {
  installed,
  catalog,
  loading,
  error,
  operatingId,
  load,
  setEnabled,
  installCatalog,
  createSkill,
  importSkill,
  removeSkill,
} = useSkillsLibrary()

const activeTab = ref<WorkspaceTab>('browse')

const selectedInstalledId = ref<string | null>(null)
const selectedCatalogId = ref<string | null>(null)
const draftDrawerKind = ref<SkillDraftKind | null>(null)

const uploadDraft = ref<SkillDraft | null>(null)
const createDraft = ref<SkillDraft | null>(null)

const removeTarget = ref<SkillDto | null>(null)
const removeOpen = ref(false)
const removeError = ref('')

onMounted(() => {
  void load()
})

const tabs = computed(() => [
  {
    value: 'browse' as const,
    label: t('app.skills.tabs.browse'),
  },
  {
    value: 'upload' as const,
    label: t('app.skills.tabs.upload'),
  },
  {
    value: 'create' as const,
    label: t('app.skills.tabs.create'),
  },
])

const drawerTarget = computed<SkillDetailTarget | null>(() => {
  if (selectedInstalledId.value) {
    const skill = installed.value.find(item => item.id === selectedInstalledId.value)
    return skill
      ? { type: 'installed', skill }
      : null
  }
  if (selectedCatalogId.value) {
    const item = catalog.value.find(entry => entry.catalogId === selectedCatalogId.value)
    return item
      ? { type: 'catalog', item }
      : null
  }
  if (draftDrawerKind.value === 'upload' && uploadDraft.value) {
    return { type: 'draft', draft: uploadDraft.value }
  }
  if (draftDrawerKind.value === 'created' && createDraft.value) {
    return { type: 'draft', draft: createDraft.value }
  }
  return null
})

const drawerOperating = computed(() => {
  const target = drawerTarget.value
  const current = operatingId.value
  if (!target || !current) {
    return false
  }
  if (target.type === 'installed') {
    return current === target.skill.id
  }
  if (target.type === 'catalog') {
    return current === `catalog:${target.item.catalogId}`
  }
  return current === (target.draft.kind === 'upload'
    ? 'draft:upload'
    : 'draft:created')
})

const catalogOperatingId = computed(() => {
  const current = operatingId.value
  return current?.startsWith('catalog:')
    ? current
    : null
})

const uploadOperating = computed(() => operatingId.value === 'draft:upload')
const createOperating = computed(() => operatingId.value === 'draft:created')

function closeDrawer(): void {
  selectedInstalledId.value = null
  selectedCatalogId.value = null
  draftDrawerKind.value = null
}

function openInstalled(skill: SkillDto): void {
  selectedCatalogId.value = null
  draftDrawerKind.value = null
  selectedInstalledId.value = skill.id
}

function openCatalog(item: SkillCatalogEntryDto): void {
  selectedInstalledId.value = null
  draftDrawerKind.value = null
  selectedCatalogId.value = item.catalogId
}

function openDraft(draft: SkillDraft): void {
  selectedInstalledId.value = null
  selectedCatalogId.value = null
  draftDrawerKind.value = draft.kind
}

function showFailure(cause: unknown): void {
  toast.show({
    tone: 'error',
    title: t('app.skills.notices.opFailed'),
    description: cause instanceof Error
      ? cause.message
      : String(cause),
  })
}

async function onToggle(skill: SkillDto, enabled: boolean): Promise<void> {
  try {
    await setEnabled(skill.id, enabled)
  }
  catch (cause) {
    showFailure(cause)
  }
}

async function onInstallCatalog(item: SkillCatalogEntryDto): Promise<void> {
  try {
    await installCatalog(item.catalogId)
    toast.show({
      tone: 'success',
      title: t('app.skills.notices.installed', { name: item.name }),
    })
  }
  catch (cause) {
    showFailure(cause)
  }
}

async function onInstallDraft(draft: SkillDraft): Promise<void> {
  try {
    if (draft.kind === 'upload') {
      await importSkill({
        fileName: draft.fileName,
        name: draft.name,
        description: draft.description,
        category: draft.category,
        content: draft.content,
      })
      uploadDraft.value = null
      toast.show({
        tone: 'success',
        title: t('app.skills.notices.imported', { name: draft.name }),
      })
    }
    else {
      await createSkill({
        name: draft.name,
        description: draft.description,
        category: draft.category,
        content: draft.content,
      })
      createDraft.value = null
      toast.show({
        tone: 'success',
        title: t('app.skills.notices.created', { name: draft.name }),
      })
    }
    if (draftDrawerKind.value === draft.kind) {
      draftDrawerKind.value = null
    }
  }
  catch (cause) {
    showFailure(cause)
  }
}

function clearDraft(draft: SkillDraft): void {
  if (draft.kind === 'upload') {
    uploadDraft.value = null
  }
  else {
    createDraft.value = null
  }
  if (draftDrawerKind.value === draft.kind) {
    draftDrawerKind.value = null
  }
}

function requestRemove(skill: SkillDto): void {
  removeTarget.value = skill
  removeError.value = ''
  removeOpen.value = true
}

async function confirmRemove(): Promise<void> {
  const skill = removeTarget.value
  if (!skill) {
    return
  }
  try {
    await removeSkill(skill.id)
    removeOpen.value = false
    removeTarget.value = null
    if (selectedInstalledId.value === skill.id) {
      selectedInstalledId.value = null
    }
    toast.show({
      tone: 'success',
      title: t('app.skills.notices.removed', { name: skill.name }),
    })
  }
  catch (cause) {
    removeError.value = cause instanceof Error
      ? cause.message
      : String(cause)
  }
}
</script>

<template>
  <div class="flex h-full flex-col overflow-hidden">
    <div class="mx-auto flex h-full w-full max-w-[1280px] flex-col gap-5 px-6 py-6">
      <Alert
        v-if="error && installed.length === 0 && !loading"
        tone="error"
        :title="t('app.skills.loadErrorTitle')"
        :message="error"
      >
        <Button variant="outline" size="sm" class="mt-3" @click="load">
          <RefreshCw class="size-3.5" :stroke-width="1.8" />
          {{ t('app.skills.retry') }}
        </Button>
      </Alert>

      <div
        v-else
        class="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto lg:flex-row lg:overflow-hidden"
      >
        <div class="flex min-h-[280px] w-full shrink-0 flex-col lg:h-full lg:min-h-0 lg:w-[300px] xl:w-[320px]">
          <SkillsInstalledPanel
            class="min-h-0 flex-1"
            :installed="installed"
            :selected-id="selectedInstalledId"
            :operating-id="operatingId"
            :loading="loading"
            @select="openInstalled"
            @toggle="onToggle"
          />
        </div>

        <div class="flex min-h-[460px] min-w-0 flex-1 flex-col gap-3.5 rounded-card border border-line bg-surface p-4 shadow-soft lg:min-h-0">
          <div class="grid shrink-0 grid-cols-3 gap-2" role="tablist" :aria-label="t('app.skills.tabs.label')">
            <button
              v-for="tab in tabs"
              :key="tab.value"
              type="button"
              role="tab"
              :aria-selected="activeTab === tab.value"
              class="h-9 cursor-pointer truncate rounded-lg border px-2 text-[13px] transition-colors"
              :class="
                activeTab === tab.value
                  ? 'border-accent bg-accent-soft font-medium text-accent-soft-foreground'
                  : 'border-line bg-surface text-ink-soft hover:border-line-strong hover:bg-surface-2'
              "
              @click="activeTab = tab.value"
            >
              {{ tab.label }}
            </button>
          </div>

          <SkillsBrowsePanel
            v-if="activeTab === 'browse'"
            :catalog="catalog"
            :operating-id="catalogOperatingId"
            @open="openCatalog"
            @install="onInstallCatalog"
          />

          <SkillsUploadPanel
            v-else-if="activeTab === 'upload'"
            v-model:draft="uploadDraft"
            :operating="uploadOperating"
            @open="openDraft"
            @install="onInstallDraft"
            @clear="clearDraft"
          />

          <SkillsCreatePanel
            v-else
            v-model:draft="createDraft"
            :operating="createOperating"
            @open="openDraft"
            @install="onInstallDraft"
            @clear="clearDraft"
          />
        </div>
      </div>
    </div>

    <SkillDetailDrawer
      :target="drawerTarget"
      :operating="drawerOperating"
      @close="closeDrawer"
      @toggle="onToggle"
      @remove="requestRemove"
      @install-catalog="onInstallCatalog"
      @install-draft="onInstallDraft"
      @clear-draft="clearDraft"
    />

    <ConfirmDialog
      v-model:open="removeOpen"
      :title="t('app.skills.confirmRemove.title')"
      :message="t('app.skills.confirmRemove.message', { name: removeTarget?.name ?? '' })"
      :confirm-text="t('app.skills.confirmRemove.confirm')"
      :loading="removeTarget ? operatingId === removeTarget.id : false"
      :error="removeError"
      @confirm="confirmRemove"
    />
  </div>
</template>
