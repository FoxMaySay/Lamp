<script setup lang="ts">
/**
 * Star toggle and action menu shared by the workspace grid cards and list rows.
 */

import type { ScriptListDto } from '@shared/types'
import type { Component } from 'vue'
import Button from '@renderer/components/ui/Button.vue'
import IconButton from '@renderer/components/ui/IconButton.vue'
import Menu from '@renderer/components/ui/Menu.vue'
import { Archive, ArchiveRestore, MoreHorizontal, Pencil, RotateCcw, Star, Trash2 } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

type WorkspaceMenuItem
  = | { type: 'item', label: string, icon?: Component, tone?: 'default' | 'danger', action: () => void }
    | { type: 'separator' }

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

const { t } = useI18n()

const starLabel = computed(() => (props.script.isStarred
  ? t('workspace.card.unstar')
  : t('workspace.card.star')))

const menuItems = computed<WorkspaceMenuItem[]>(() => {
  if (props.script.deletedAt !== null) {
    return [
      {
        type: 'item',
        label: t('workspace.trash.restore'),
        icon: RotateCcw,
        action: () => emit('restore'),
      },
      { type: 'separator' },
      {
        type: 'item',
        label: t('workspace.trash.purge'),
        icon: Trash2,
        tone: 'danger',
        action: () => emit('purge'),
      },
    ]
  }
  return [
    {
      type: 'item',
      label: t('workspace.card.rename'),
      icon: Pencil,
      action: () => emit('rename'),
    },
    {
      type: 'item',
      label: props.script.archivedAt
        ? t('workspace.card.restore')
        : t('workspace.card.archive'),
      icon: props.script.archivedAt
        ? ArchiveRestore
        : Archive,
      action: () => emit('toggleArchive'),
    },
    { type: 'separator' },
    {
      type: 'item',
      label: t('workspace.card.delete'),
      icon: Trash2,
      tone: 'danger',
      action: () => emit('remove'),
    },
  ]
})
</script>

<template>
  <div class="flex items-center gap-0.5">
    <IconButton
      v-if="script.deletedAt === null"
      :label="starLabel"
      :pressed="script.isStarred"
      :disabled="busy"
      @click="emit('toggleStar')"
    >
      <Star
        class="size-4"
        :stroke-width="1.8"
        :fill="script.isStarred ? 'currentColor' : 'none'"
        :class="script.isStarred ? 'text-warning' : ''"
      />
    </IconButton>

    <Menu :items="menuItems">
      <Button
        variant="ghost"
        size="icon"
        :disabled="busy"
        :aria-label="t('workspace.card.more')"
      >
        <MoreHorizontal class="size-4" :stroke-width="1.8" />
      </Button>
    </Menu>
  </div>
</template>
