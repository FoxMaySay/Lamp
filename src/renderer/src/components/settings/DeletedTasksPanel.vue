<script setup lang="ts">
/**
 * Deleted-task bin: lists soft-deleted tasks so they can be restored or removed for good.
 *
 * Restoring returns the task and its project to the sidebar; purging permanently deletes the task row.
 */

import type { TaskDto } from '@shared/types'
import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import ConfirmDialog from '@renderer/components/ui/ConfirmDialog.vue'
import EmptyState from '@renderer/components/ui/EmptyState.vue'
import { useProjects } from '@renderer/composables/useProjects'
import { useTasks } from '@renderer/composables/useTasks'
import { useToast } from '@renderer/composables/useToast'
import { taskFailureMessage } from '@renderer/lib/tasks'
import { RotateCcw, Trash2 } from 'lucide-vue-next'
import { onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SettingsSectionCard from './SettingsSectionCard.vue'

const { t, locale } = useI18n()
const toast = useToast()
const { deletedTasks, deletedLoading, deletedError, loadDeleted, restore, purge } = useTasks()
const { revision: projectsRevision, load: loadProjects } = useProjects()

const busyId = ref<string | null>(null)
const purgeTarget = ref<TaskDto | null>(null)
const purgeOpen = ref(false)
const purgeError = ref('')
const purging = ref(false)

onMounted(() => {
  void loadDeleted()
})

watch(projectsRevision, () => {
  void loadDeleted()
})

function describe(cause: unknown): string {
  return taskFailureMessage(cause, t)
}

function deletedAtLabel(value: string | null): string {
  if (value === null) {
    return ''
  }
  const date = new Intl.DateTimeFormat(locale.value, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
  return t('app.settings.deletedTasks.deletedAt', { date })
}

async function restoreTask(task: TaskDto): Promise<void> {
  if (busyId.value !== null) {
    return
  }
  busyId.value = task.id
  try {
    await restore(task.id)
    await loadProjects()
    toast.show({
      tone: 'success',
      title: t('app.settings.deletedTasks.restored'),
    })
  }
  catch (cause) {
    toast.show({
      tone: 'error',
      title: t('app.settings.deletedTasks.opFailed'),
      description: describe(cause),
    })
  }
  finally {
    busyId.value = null
  }
}

function requestPurge(task: TaskDto): void {
  purgeTarget.value = task
  purgeError.value = ''
  purgeOpen.value = true
}

async function confirmPurge(): Promise<void> {
  const target = purgeTarget.value
  if (!target || purging.value) {
    return
  }
  purging.value = true
  purgeError.value = ''
  try {
    await purge(target.id)
    purgeOpen.value = false
    purgeTarget.value = null
    toast.show({
      tone: 'success',
      title: t('app.settings.deletedTasks.purged'),
    })
  }
  catch (cause) {
    purgeError.value = describe(cause)
  }
  finally {
    purging.value = false
  }
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <SettingsSectionCard :title="t('app.settings.deletedTasks.title')">
      <div
        v-if="deletedLoading && deletedTasks.length === 0"
        class="px-4 py-10 text-center text-[13px] text-muted"
      >
        {{ t('app.common.loading') }}
      </div>

      <div v-else-if="deletedError && deletedTasks.length === 0" class="p-4">
        <Alert
          tone="error"
          :title="t('app.settings.deletedTasks.loadError')"
          :message="describe(deletedError.cause)"
        >
          <Button variant="outline" size="sm" class="mt-3" @click="loadDeleted">
            {{ t('app.settings.deletedTasks.retry') }}
          </Button>
        </Alert>
      </div>

      <div v-else-if="deletedTasks.length === 0" class="p-4">
        <EmptyState
          :title="t('app.settings.deletedTasks.emptyTitle')"
          :description="t('app.settings.deletedTasks.emptyDescription')"
        >
          <template #icon>
            <Trash2 class="size-[18px]" :stroke-width="1.8" />
          </template>
        </EmptyState>
      </div>

      <ul v-else>
        <li
          v-for="task in deletedTasks"
          :key="task.id"
          class="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0"
        >
          <div class="min-w-0 flex-1">
            <p class="truncate text-[14px] font-normal text-ink">
              {{ task.title }}
            </p>
            <p class="mt-0.5 text-[12.5px] text-muted">
              {{ deletedAtLabel(task.deletedAt) }}
            </p>
          </div>
          <Button variant="ghost" size="sm" :disabled="busyId !== null" @click="restoreTask(task)">
            <RotateCcw class="size-4" :stroke-width="1.8" />
            {{ t('app.settings.deletedTasks.restore') }}
          </Button>
          <Button
            variant="danger-soft"
            size="sm"
            :disabled="busyId !== null"
            @click="requestPurge(task)"
          >
            <Trash2 class="size-4" :stroke-width="1.8" />
            {{ t('app.settings.deletedTasks.purge') }}
          </Button>
        </li>
      </ul>
    </SettingsSectionCard>

    <ConfirmDialog
      v-model:open="purgeOpen"
      :title="t('app.settings.deletedTasks.confirmPurge.title')"
      :message="t('app.settings.deletedTasks.confirmPurge.message')"
      :confirm-text="t('app.settings.deletedTasks.confirmPurge.confirm')"
      :loading="purging"
      :error="purgeError"
      @confirm="confirmPurge"
    />
  </div>
</template>
