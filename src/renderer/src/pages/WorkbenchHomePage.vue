<script setup lang="ts">
/**
 * Project home page: script title and kind, project statistics, page entries and the danger zone.
 *
 * Deleting the script follows the typed-name confirmation; a missing script is reported and sends
 * the user back to the workspace instead of leaving a dead workbench open.
 */

import type { Component } from 'vue'
import Badge from '@renderer/components/ui/Badge.vue'
import Button from '@renderer/components/ui/Button.vue'
import Card from '@renderer/components/ui/Card.vue'
import WorkbenchDeleteDialog from '@renderer/components/workbench/WorkbenchDeleteDialog.vue'
import { useScriptDetail } from '@renderer/composables/useScriptDetail'
import { useToast } from '@renderer/composables/useToast'
import { ApiError, call } from '@renderer/lib/api'
import { ArrowRight, Clapperboard, Film, ListTree, PenLine, Trash2 } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRouter } from 'vue-router'

interface EntryCard {
  key: string
  title: string
  description: string
  icon: Component
  to: string
}

const { t, locale } = useI18n()
const router = useRouter()
const toast = useToast()
const { detail, scriptId } = useScriptDetail()

const numberFormat = computed(() => new Intl.NumberFormat(locale.value))
const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value, {
  dateStyle: 'medium',
  timeStyle: 'short',
}))

const infoRows = computed(() => {
  const current = detail.value
  if (!current) {
    return []
  }
  return [
    {
      label: t('script.shell.overview.createdAt'),
      value: dateFormat.value.format(new Date(current.createdAt)),
    },
    {
      label: t('script.shell.overview.updatedAt'),
      value: dateFormat.value.format(new Date(current.updatedAt)),
    },
    {
      label: t('script.shell.overview.outlineChars'),
      value: numberFormat.value.format(current.stats.outlineChars),
    },
    {
      label: t('script.shell.overview.characterCount'),
      value: numberFormat.value.format(current.stats.characterCount),
    },
    {
      label: t('script.shell.overview.propCount'),
      value: numberFormat.value.format(current.stats.propCount),
    },
    {
      label: t('script.shell.overview.scriptChars'),
      value: numberFormat.value.format(current.stats.scriptChars),
    },
  ]
})

const entries = computed<EntryCard[]>(() => {
  const base = `/workbench/${scriptId.value}`
  return [
    {
      key: 'write',
      title: t('script.shell.overview.entries.write.title'),
      description: t('script.shell.overview.entries.write.description'),
      icon: PenLine,
      to: `${base}/write`,
    },
    {
      key: 'outline',
      title: t('script.shell.overview.entries.outline.title'),
      description: t('script.shell.overview.entries.outline.description'),
      icon: ListTree,
      to: `${base}/outline`,
    },
    {
      key: 'storyboard',
      title: t('script.shell.overview.entries.storyboard.title'),
      description: t('script.shell.overview.entries.storyboard.description'),
      icon: Film,
      to: `${base}/storyboard`,
    },
    {
      key: 'scenes',
      title: t('script.shell.overview.entries.scenes.title'),
      description: t('script.shell.overview.entries.scenes.description'),
      icon: Clapperboard,
      to: `${base}/scenes`,
    },
  ]
})

const deleteOpen = ref(false)
const deleting = ref(false)
const deleteError = ref('')

function openDelete(): void {
  deleteError.value = ''
  deleteOpen.value = true
}

function closeDelete(): void {
  if (deleting.value) {
    return
  }
  deleteOpen.value = false
  deleteError.value = ''
}

async function confirmDelete(): Promise<void> {
  if (deleting.value) {
    return
  }
  deleting.value = true
  deleteError.value = ''
  try {
    await call(window.api.scripts.remove(scriptId.value))
    deleteOpen.value = false
    toast.show({
      tone: 'success',
      title: t('script.shell.overview.deleteToast'),
    })
    await router.push('/workspace')
  }
  catch (cause) {
    if (cause instanceof ApiError && cause.name === 'SCRIPT_NOT_FOUND') {
      deleteOpen.value = false
      toast.show({
        tone: 'error',
        title: t('script.shell.overview.deleteNotFound'),
      })
      await router.push('/workspace')
    }
    else {
      deleteError.value = t('script.shell.overview.deleteRetry')
    }
  }
  finally {
    deleting.value = false
  }
}
</script>

<template>
  <div v-if="detail" class="mx-auto flex max-w-4xl flex-col gap-6 px-8 py-8">
    <section class="min-w-0">
      <p class="text-[11px] tracking-[0.16em] text-accent uppercase">
        {{ t('script.shell.overview.kicker') }}
      </p>
      <div class="mt-2 flex flex-wrap items-center gap-2.5">
        <h1 class="font-display text-[30px] leading-tight text-ink">
          {{ detail.name }}
        </h1>
        <Badge variant="accent">
          {{ t(`script.shell.overview.kind.${detail.kind}`) }}
        </Badge>
      </div>
    </section>

    <Card class="flex flex-col gap-4">
      <h2 class="text-[13px] font-semibold text-ink">
        {{ t('script.shell.overview.infoTitle') }}
      </h2>
      <dl class="grid gap-x-8 gap-y-2 sm:grid-cols-2">
        <div
          v-for="row in infoRows"
          :key="row.label"
          class="flex items-baseline justify-between gap-3 border-b border-dashed border-line pb-2"
        >
          <dt class="text-[12px] text-muted">
            {{ row.label }}
          </dt>
          <dd class="font-mono text-[12px] text-ink">
            {{ row.value }}
          </dd>
        </div>
      </dl>
      <p class="text-[11.5px] leading-5 text-muted">
        {{ t('script.shell.overview.infoHint') }}
      </p>
    </Card>

    <section class="space-y-3">
      <h2 class="text-[11px] font-medium tracking-[0.12em] text-muted uppercase">
        {{ t('script.shell.overview.entriesTitle') }}
      </h2>
      <div class="grid gap-3 sm:grid-cols-2">
        <Card
          v-for="entry in entries"
          :key="entry.key"
          :padded="false"
          class="group relative p-4 transition-shadow duration-200 hover:shadow-overlay"
        >
          <RouterLink
            :to="entry.to"
            class="absolute inset-0 z-0 rounded-card"
            :aria-label="entry.title"
          />
          <div class="pointer-events-none relative z-10 flex items-start gap-3">
            <div class="grid size-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
              <component :is="entry.icon" class="size-4" :stroke-width="1.8" />
            </div>
            <div class="min-w-0 flex-1">
              <p class="text-[13.5px] font-medium text-ink">
                {{ entry.title }}
              </p>
              <p class="mt-0.5 text-[12px] leading-5 text-muted">
                {{ entry.description }}
              </p>
            </div>
            <ArrowRight
              class="mt-0.5 size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent"
              :stroke-width="1.8"
            />
          </div>
        </Card>
      </div>
    </section>

    <Card class="flex flex-wrap items-center justify-between gap-4">
      <div class="min-w-0 flex-1">
        <h2 class="text-[13px] font-semibold text-ink">
          {{ t('script.shell.overview.dangerTitle') }}
        </h2>
        <p class="mt-1 text-[12px] leading-5 text-muted">
          {{ t('script.shell.overview.dangerDescription') }}
        </p>
      </div>
      <Button variant="danger-soft" size="sm" @click="openDelete">
        <Trash2 class="size-3.5" :stroke-width="1.8" />
        {{ t('script.shell.common.deleteScript') }}
      </Button>
    </Card>

    <WorkbenchDeleteDialog
      :open="deleteOpen"
      :script-name="detail.name"
      :loading="deleting"
      :error="deleteError"
      @update:open="(value) => { if (!value) closeDelete() }"
      @confirm="confirmDelete"
    />
  </div>
</template>
