<script setup lang="ts">
/**
 * Grid card for one script; the full-card link sits under a pointer-transparent content layer so
 * the star and menu controls keep their own clicks.
 */

import type { ScriptListDto } from '@shared/types'
import Badge from '@renderer/components/ui/Badge.vue'
import Card from '@renderer/components/ui/Card.vue'
import { trashDaysLeft } from '@shared/utils/script-trash'
import { ArrowRight, FileText, Trash2 } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import WorkspaceActions from './WorkspaceActions.vue'

const props = defineProps<{
  script: ScriptListDto
  busy: boolean
}>()

const emit = defineEmits<{
  toggleStar: []
  rename: []
  toggleArchive: []
  remove: []
  restore: []
  purge: []
}>()

const { t, locale } = useI18n()

const numberFormat = computed(() => new Intl.NumberFormat(locale.value))
const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value, {
  dateStyle: 'medium',
  timeStyle: 'short',
}))

const updatedAt = computed(() => dateFormat.value.format(new Date(props.script.updatedAt)))
const deletedAt = computed(() => props.script.deletedAt === null
  ? ''
  : dateFormat.value.format(new Date(props.script.deletedAt)))
const trashDays = computed(() => props.script.deletedAt === null
  ? 0
  : trashDaysLeft(props.script.deletedAt))
const sceneCount = computed(() => numberFormat.value.format(props.script.sceneCount))
const charCount = computed(() => numberFormat.value.format(props.script.scriptChars))
</script>

<template>
  <Card
    :padded="false"
    class="group relative flex h-full flex-col gap-4 p-5 transition-shadow duration-200 hover:shadow-overlay"
  >
    <RouterLink
      v-if="script.deletedAt === null"
      :to="`/workbench/${script.id}`"
      class="absolute inset-0 z-0 rounded-card"
      :aria-label="t('workspace.card.open', { name: script.name })"
    />

    <div class="pointer-events-none relative z-10 flex items-start justify-between gap-2">
      <div class="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-2 text-muted">
        <Trash2 v-if="script.deletedAt !== null" class="size-4" :stroke-width="1.8" />
        <FileText v-else class="size-4" :stroke-width="1.8" />
      </div>
      <div class="pointer-events-auto">
        <WorkspaceActions
          :script="script"
          :busy="busy"
          @toggle-star="emit('toggleStar')"
          @rename="emit('rename')"
          @toggle-archive="emit('toggleArchive')"
          @remove="emit('remove')"
          @restore="emit('restore')"
          @purge="emit('purge')"
        />
      </div>
    </div>

    <div class="pointer-events-none relative z-10 min-w-0 flex-1 space-y-2">
      <h3 class="truncate text-[14px] font-medium text-ink">
        {{ script.name }}
      </h3>
      <div class="flex flex-wrap items-center gap-1.5">
        <Badge variant="neutral">
          {{ t(`workspace.kind.${script.kind}`) }}
        </Badge>
        <Badge v-if="script.deletedAt !== null" variant="warning">
          {{ t('workspace.trash.badge') }}
        </Badge>
        <Badge v-else-if="script.archivedAt" variant="outline">
          {{ t('workspace.card.archived') }}
        </Badge>
      </div>
      <p v-if="script.deletedAt !== null" class="text-[11.5px] text-muted">
        {{ t('workspace.trash.deletedAt') }} {{ deletedAt }}
      </p>
      <p v-else class="text-[11.5px] text-muted">
        {{ t('workspace.card.updatedAt') }} {{ updatedAt }}
      </p>
    </div>

    <div class="pointer-events-none relative z-10 flex items-center justify-between gap-3 border-t border-line pt-3 font-mono text-[11.5px] text-muted">
      <span class="min-w-0 truncate">
        {{ t('workspace.card.scenes', { count: sceneCount }) }} · {{ t('workspace.card.chars', { count: charCount }) }}
      </span>
      <span
        v-if="script.deletedAt !== null"
        class="flex shrink-0 items-center gap-1 font-sans text-[11.5px] text-muted"
      >
        {{ t('workspace.trash.daysLeft', { count: trashDays }) }}
      </span>
      <span v-else class="flex shrink-0 items-center gap-1 font-sans text-[11.5px] text-accent-soft-foreground">
        {{ t('workspace.card.continue') }}
        <ArrowRight class="size-3.5 transition-transform group-hover:translate-x-0.5" :stroke-width="1.8" />
      </span>
    </div>
  </Card>
</template>
