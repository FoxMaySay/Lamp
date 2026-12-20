<script setup lang="ts">
/**
 * Locations page: location cards derived from scene heading places in the script body.
 *
 * Cards are sorted by appearance count by the main process, show the count and description, and
 * support editing the description only.
 */

import type { ScriptLocationDto } from '@shared/types'
import LocationFormDialog from '@renderer/components/locations/LocationFormDialog.vue'
import Alert from '@renderer/components/ui/Alert.vue'
import Badge from '@renderer/components/ui/Badge.vue'
import Button from '@renderer/components/ui/Button.vue'
import EmptyState from '@renderer/components/ui/EmptyState.vue'
import IconButton from '@renderer/components/ui/IconButton.vue'
import WorkbenchPageHeader from '@renderer/components/workbench/WorkbenchPageHeader.vue'
import { useScriptDetail } from '@renderer/composables/useScriptDetail'
import { useScriptLocations } from '@renderer/composables/useScriptLocations'
import { useToast } from '@renderer/composables/useToast'
import { ApiError, call } from '@renderer/lib/api'
import { MapPin, Pencil } from 'lucide-vue-next'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const toast = useToast()
const { scriptId } = useScriptDetail()
const { locations, loading, error, load, replaceLocation } = useScriptLocations(scriptId)

const dialogOpen = ref(false)
const dialogTarget = ref<ScriptLocationDto | null>(null)
const dialogBusy = ref(false)
const dialogError = ref('')

function openEdit(location: ScriptLocationDto): void {
  dialogTarget.value = location
  dialogError.value = ''
  dialogBusy.value = false
  dialogOpen.value = true
}

function closeDialog(): void {
  if (dialogBusy.value) {
    return
  }
  dialogOpen.value = false
  dialogError.value = ''
  dialogTarget.value = null
}

async function submitDialog(payload: { description: string }): Promise<void> {
  const target = dialogTarget.value
  if (!target || dialogBusy.value) {
    return
  }
  dialogBusy.value = true
  dialogError.value = ''
  try {
    const updated = await call(window.api.locations.update(scriptId.value, target.id, payload))
    replaceLocation(updated)
    dialogOpen.value = false
    dialogTarget.value = null
    toast.show({
      tone: 'success',
      title: t('script.shell.locations.updateToast'),
    })
  }
  catch (cause) {
    if (cause instanceof ApiError) {
      if (cause.name === 'SCRIPT_TEXT_TOO_LONG') {
        dialogError.value = t('script.shell.locations.errorTooLong')
      }
      else if (cause.name === 'SCRIPT_LOCATION_NOT_FOUND') {
        dialogError.value = t('script.shell.locations.missing')
      }
      else {
        dialogError.value = t('script.shell.locations.saveError')
      }
    }
    else {
      dialogError.value = t('script.shell.locations.saveError')
    }
  }
  finally {
    dialogBusy.value = false
  }
}
</script>

<template>
  <div class="mx-auto flex w-full max-w-5xl flex-col gap-6 px-8 py-8">
    <WorkbenchPageHeader :title="t('script.shell.locations.title')">
      <template #meta>
        <Badge v-if="locations.length > 0">
          {{ t('script.shell.locations.count', { count: locations.length }) }}
        </Badge>
      </template>
    </WorkbenchPageHeader>

    <div v-if="loading && locations.length === 0" class="py-10 text-center text-[13px] text-muted">
      {{ t('app.common.loading') }}
    </div>

    <Alert v-else-if="error" tone="error" :message="t('script.shell.locations.loadError')">
      <Button variant="outline" size="sm" class="mt-3" @click="load">
        {{ t('script.shell.common.retry') }}
      </Button>
    </Alert>

    <EmptyState
      v-else-if="locations.length === 0"
      :title="t('script.shell.locations.emptyTitle')"
      :description="t('script.shell.locations.emptyDescription')"
    >
      <template #icon>
        <MapPin class="size-4" :stroke-width="1.8" />
      </template>
    </EmptyState>

    <div v-else class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <article
        v-for="location in locations"
        :key="location.id"
        class="group relative flex flex-col rounded-card bg-surface p-5 shadow-soft transition-shadow duration-200 hover:shadow-overlay"
      >
        <div class="flex items-start gap-3">
          <div class="grid size-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-soft-foreground">
            <MapPin class="size-4" :stroke-width="1.8" />
          </div>
          <div class="min-w-0 flex-1">
            <p class="truncate text-[15px] font-semibold text-ink">
              {{ location.name }}
            </p>
            <p class="mt-1 text-[11.5px] text-muted">
              {{ t('script.shell.locations.sceneCount', { count: location.sceneCount }) }}
            </p>
          </div>
          <IconButton
            :label="t('script.shell.locations.editAriaLabel', { name: location.name })"
            class="size-8 shrink-0"
            @click="openEdit(location)"
          >
            <Pencil class="size-3.5" :stroke-width="1.8" />
          </IconButton>
        </div>
        <p class="mt-4 line-clamp-3 border-t border-line pt-3 text-[12px] leading-5 text-ink-soft">
          {{ location.description.trim() || t('script.shell.locations.noDescription') }}
        </p>
      </article>
    </div>

    <LocationFormDialog
      :open="dialogOpen"
      :name="dialogTarget?.name ?? ''"
      :initial-description="dialogTarget?.description ?? ''"
      :loading="dialogBusy"
      :error="dialogError"
      @update:open="(value) => { if (!value) closeDialog() }"
      @submit="submitDialog"
    />
  </div>
</template>
