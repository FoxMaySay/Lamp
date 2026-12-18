<script setup lang="ts">
/**
 * Workspace: the script list read through `window.api`.
 *
 * This page currently proves the data path end to end — list, empty state, failed load — while
 * searching, grouping, sorting, creation and destructive actions belong to the workspace phase.
 */

import type { ScriptListDto } from '@shared/types'
import Alert from '@renderer/components/ui/Alert.vue'
import Badge from '@renderer/components/ui/Badge.vue'
import Button from '@renderer/components/ui/Button.vue'
import Card from '@renderer/components/ui/Card.vue'
import EmptyState from '@renderer/components/ui/EmptyState.vue'
import { call } from '@renderer/lib/api'
import { FileText, RefreshCw } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { t, locale } = useI18n()

const scripts = ref<ScriptListDto[]>([])
const loading = ref(true)
const error = ref<string | null>(null)

const summary = computed(() => t('workspace.summary', {
  active: scripts.value.filter(script => !script.archivedAt).length,
  starred: scripts.value.filter(script => script.isStarred).length,
  archived: scripts.value.filter(script => script.archivedAt !== null).length,
}))

const numberFormat = computed(() => new Intl.NumberFormat(locale.value))
const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value, {
  dateStyle: 'medium',
  timeStyle: 'short',
}))

function formatNumber(value: number): string {
  return numberFormat.value.format(value)
}

function formatDate(value: string): string {
  return dateFormat.value.format(new Date(value))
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

onMounted(() => {
  void load()
})
</script>

<template>
  <div class="h-full overflow-y-auto">
    <div class="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <section class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="text-[11px] tracking-[0.16em] text-accent uppercase">
            {{ t('app.nav.workspace') }}
          </p>
          <h1 class="mt-2 font-display text-[34px] leading-tight text-ink">
            {{ t('workspace.title') }}
          </h1>
          <p class="mt-1.5 text-[13px] text-muted">
            {{ summary }}
          </p>
        </div>
      </section>

      <Alert
        v-if="error"
        tone="error"
        :title="t('workspace.loadError.title')"
        :message="t('workspace.loadError.message')"
      >
        <Button variant="outline" size="sm" class="mt-3" @click="load">
          <RefreshCw class="size-3.5" />
          {{ t('workspace.loadError.retry') }}
        </Button>
      </Alert>

      <p v-else-if="loading" class="text-[13px] text-muted">
        {{ t('app.common.loading') }}
      </p>

      <Card v-else-if="scripts.length > 0" :padded="false" class="overflow-hidden">
        <ul class="divide-y divide-line">
          <li
            v-for="script in scripts"
            :key="script.id"
            class="flex items-center gap-4 px-5 py-4"
          >
            <div class="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-2 text-muted">
              <FileText class="size-4" :stroke-width="1.8" />
            </div>

            <div class="min-w-0 flex-1 space-y-1">
              <div class="flex items-center gap-2">
                <p class="truncate text-[13.5px] font-medium text-ink">
                  {{ script.name }}
                </p>
                <Badge variant="neutral">
                  {{ t(`workspace.kind.${script.kind}`) }}
                </Badge>
                <Badge v-if="script.archivedAt" variant="outline">
                  {{ t('workspace.card.archived') }}
                </Badge>
              </div>
              <p class="text-[11.5px] text-muted">
                {{ formatDate(script.updatedAt) }}
              </p>
            </div>

            <div class="flex shrink-0 items-center gap-4 font-mono text-[11.5px] text-muted">
              <span>{{ t('workspace.card.scenes', { count: formatNumber(script.sceneCount) }) }}</span>
              <span>{{ t('workspace.card.chars', { count: formatNumber(script.scriptChars) }) }}</span>
            </div>
          </li>
        </ul>
      </Card>

      <EmptyState
        v-else
        :title="t('workspace.empty.title')"
        :description="t('workspace.empty.description')"
      >
        <template #icon>
          <FileText class="size-4" :stroke-width="1.8" />
        </template>
      </EmptyState>
    </div>
  </div>
</template>
