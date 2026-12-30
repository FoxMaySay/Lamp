<script setup lang="ts">
/**
 * Storage management pane: database location, on-disk usage breakdown and cache cleanup
 * (WAL checkpoint + VACUUM) plus the shortcut to open the data directory.
 */

import type { StorageCategoryKey } from '@shared/types'
import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import ConfirmDialog from '@renderer/components/ui/ConfirmDialog.vue'
import { useStorageManagement } from '@renderer/composables/useStorageManagement'
import { useToast } from '@renderer/composables/useToast'
import { call } from '@renderer/lib/api'
import {
  Database,
  FolderClock,
  FolderOpen,
  HardDrive,
  ListTodo,
  Loader2,
  NotebookPen,
  RefreshCw,
  Trash2,
} from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import SettingsInfoRow from './SettingsInfoRow.vue'
import SettingsListRow from './SettingsListRow.vue'
import SettingsSectionCard from './SettingsSectionCard.vue'

const { t, locale } = useI18n()
const toast = useToast()
const { overview, loading, operating, error, load, compact } = useStorageManagement()

const confirmOpen = ref(false)

onMounted(() => {
  void load()
})

const rowIcons: Record<StorageCategoryKey, typeof Database> = {
  database: Database,
  wal: FolderClock,
  notes: NotebookPen,
  tasks: ListTodo,
}

const numberFormat = computed(() => new Intl.NumberFormat(locale.value))

const usageRows = computed(() =>
  (overview.value?.rows ?? []).map(row => ({
    key: row.key,
    icon: rowIcons[row.key],
    title: t(`app.settings.storage.usage.categories.${row.key}`),
    value: formatBytes(row.bytes),
  })),
)

function formatBytes(bytes: number): string {
  const safe = Math.max(0, bytes)
  if (safe < 1024) {
    return `${safe} B`
  }
  const units = ['KB', 'MB', 'GB']
  let value = safe / 1024
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  const formatted = value >= 100
    ? value.toFixed(0)
    : value.toFixed(1)
  return `${formatted} ${units[unitIndex]}`
}

async function confirmCompact(): Promise<void> {
  try {
    await compact()
    confirmOpen.value = false
    toast.show({
      tone: 'success',
      title: t('app.settings.storage.compactSuccess'),
    })
  }
  catch (cause) {
    toast.show({
      tone: 'error',
      title: t('app.settings.storage.compactFailed'),
      description: cause instanceof Error
        ? cause.message
        : String(cause),
    })
  }
}

async function openDirectory(): Promise<void> {
  try {
    await call(window.api.openUserData())
  }
  catch (cause) {
    toast.show({
      tone: 'error',
      title: t('app.settings.storage.openFailed'),
      description: cause instanceof Error
        ? cause.message
        : String(cause),
    })
  }
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <SettingsSectionCard :title="t('app.settings.storage.database.title')">
      <SettingsInfoRow
        :label="t('app.settings.storage.database.pathLabel')"
        :value="overview?.databasePath ?? '—'"
        show-divider
      />
      <SettingsInfoRow
        :label="t('app.settings.storage.database.noteCountLabel')"
        :value="overview ? t('app.settings.storage.database.noteCountValue', { count: numberFormat.format(overview.noteCount) }) : '—'"
        show-divider
      />
      <SettingsInfoRow
        :label="t('app.settings.storage.database.taskCountLabel')"
        :value="overview ? t('app.settings.storage.database.taskCountValue', { count: numberFormat.format(overview.taskCount) }) : '—'"
      />
    </SettingsSectionCard>

    <SettingsSectionCard :title="t('app.settings.storage.usage.title')">
      <div
        v-if="!overview && loading"
        class="flex items-center justify-center gap-2 px-4 py-10 text-[12.5px] text-muted"
      >
        <Loader2 class="size-4 animate-spin" />
        {{ t('app.settings.storage.usage.loading') }}
      </div>

      <div v-else-if="error && !overview" class="p-4">
        <Alert tone="error" :title="t('app.settings.storage.usage.error')" :message="error">
          <Button variant="outline" size="sm" class="mt-3" @click="load">
            <RefreshCw class="size-3.5" :stroke-width="1.8" />
            {{ t('app.settings.storage.retry') }}
          </Button>
        </Alert>
      </div>

      <template v-else-if="overview">
        <SettingsListRow
          v-for="row in usageRows"
          :key="row.key"
          :icon="row.icon"
          :title="row.title"
          :value="row.value"
          show-divider
        />
        <SettingsListRow
          :icon="HardDrive"
          :title="t('app.settings.storage.usage.total')"
          :value="formatBytes(overview.totalBytes)"
        />
      </template>
    </SettingsSectionCard>

    <div class="flex flex-col gap-2.5">
      <Button
        variant="secondary"
        class="w-full"
        :disabled="!overview || operating || loading"
        @click="confirmOpen = true"
      >
        <Trash2 class="size-4" :stroke-width="1.8" />
        {{ t('app.settings.storage.actions.compact') }}
      </Button>
      <Button variant="outline" class="w-full" :disabled="operating" @click="openDirectory">
        <FolderOpen class="size-4" :stroke-width="1.8" />
        {{ t('app.settings.storage.actions.openDir') }}
      </Button>
    </div>

    <ConfirmDialog
      v-model:open="confirmOpen"
      :title="t('app.settings.storage.compactConfirm.title')"
      :message="t('app.settings.storage.compactConfirm.message')"
      :confirm-text="t('app.settings.storage.actions.compact')"
      :loading="operating"
      @confirm="confirmCompact"
    />
  </div>
</template>
