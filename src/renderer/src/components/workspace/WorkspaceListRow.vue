<script setup lang="ts">
/**
 * List row for one script; same layered overlay approach as the grid card so the row opens the
 * script while the star and menu stay independently clickable.
 */

import type { ScriptListDto } from '@shared/types'
import Badge from '@renderer/components/ui/Badge.vue'
import { trashDaysLeft } from '@shared/utils/script-trash'
import { FileText, Trash2 } from 'lucide-vue-next'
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
  <li class="relative flex items-center gap-4 px-5 py-4 transition-colors hover:bg-fill/60">
    <RouterLink
      v-if="script.deletedAt === null"
      :to="`/workbench/${script.id}`"
      class="absolute inset-0 z-0"
      :aria-label="t('workspace.card.open', { name: script.name })"
    />

    <div class="pointer-events-none relative z-10 grid size-9 shrink-0 place-items-center rounded-lg bg-surface-2 text-muted">
      <Trash2 v-if="script.deletedAt !== null" class="size-4" :stroke-width="1.8" />
      <FileText v-else class="size-4" :stroke-width="1.8" />
    </div>

    <div class="pointer-events-none relative z-10 min-w-0 flex-1 space-y-1">
      <div class="flex items-center gap-2">
        <p class="truncate text-[13.5px] font-medium text-ink">
          {{ script.name }}
        </p>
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
        {{ t('workspace.trash.deletedAt') }} {{ deletedAt }} · {{ t('workspace.trash.daysLeft', { count: trashDays }) }}
      </p>
      <p v-else class="text-[11.5px] text-muted">
        {{ t('workspace.card.updatedAt') }} {{ updatedAt }}
      </p>
    </div>

    <div class="pointer-events-none relative z-10 flex shrink-0 items-center gap-4 font-mono text-[11.5px] text-muted">
      <span class="hidden sm:inline">{{ t('workspace.card.scenes', { count: sceneCount }) }}</span>
      <span class="hidden sm:inline">{{ t('workspace.card.chars', { count: charCount }) }}</span>
    </div>

    <div class="pointer-events-auto relative z-10 shrink-0">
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
  </li>
</template>
