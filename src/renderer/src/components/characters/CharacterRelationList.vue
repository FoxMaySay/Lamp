<script setup lang="ts">
/**
 * One direction of a character's relationships (outgoing or incoming), with edit/delete actions.
 * The parent owns the dialog and deletion confirmation; this list only resolves the other character.
 */

import type { ScriptCharacterDto, ScriptCharacterRelationDto } from '@shared/types'
import Badge from '@renderer/components/ui/Badge.vue'
import Card from '@renderer/components/ui/Card.vue'
import IconButton from '@renderer/components/ui/IconButton.vue'
import { Pencil, Share2, Trash2 } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import CharacterAvatar from './CharacterAvatar.vue'

const props = defineProps<{
  title: string
  emptyText: string
  relations: ScriptCharacterRelationDto[]
  characters: ScriptCharacterDto[]
  direction: 'outgoing' | 'incoming'
}>()

const emit = defineEmits<{
  edit: [relation: ScriptCharacterRelationDto]
  remove: [relation: ScriptCharacterRelationDto]
}>()

const { t } = useI18n()

const characterById = computed(() => new Map(props.characters.map(item => [item.id, item])))

function otherCharacter(relation: ScriptCharacterRelationDto): ScriptCharacterDto | null {
  const id = props.direction === 'outgoing'
    ? relation.toCharacterId
    : relation.fromCharacterId
  return characterById.value.get(id) ?? null
}
</script>

<template>
  <Card class="flex flex-col gap-2">
    <div class="flex items-center gap-2">
      <Share2 class="size-3.5 text-muted" :stroke-width="1.8" />
      <h3 class="text-[12.5px] font-semibold text-ink">
        {{ props.title }}
      </h3>
      <Badge v-if="props.relations.length > 0">
        {{ props.relations.length }}
      </Badge>
    </div>
    <p v-if="props.relations.length === 0" class="py-3 text-[12px] text-muted">
      {{ props.emptyText }}
    </p>
    <ul v-else class="divide-y divide-line">
      <li v-for="relation in props.relations" :key="relation.id" class="flex items-start gap-3 py-3">
        <CharacterAvatar
          :name="otherCharacter(relation)?.name ?? ''"
          :image="otherCharacter(relation)?.image ?? ''"
          size="sm"
        />
        <div class="min-w-0 flex-1">
          <p class="text-[13px] text-ink">
            <template v-if="props.direction === 'outgoing'">
              <span class="font-medium">{{ relation.relation }}</span>
              <span class="text-muted"> · {{ otherCharacter(relation)?.name ?? '' }}</span>
            </template>
            <template v-else>
              <span class="font-medium">{{ otherCharacter(relation)?.name ?? '' }}</span>
              <span class="text-muted"> → {{ relation.relation }}</span>
            </template>
          </p>
          <p v-if="relation.note.trim()" class="mt-1 text-[12px] leading-5 text-ink-soft">
            {{ relation.note }}
          </p>
          <p v-else class="mt-1 text-[12px] text-muted">
            {{ t('script.shell.characters.relations.emptyNote') }}
          </p>
        </div>
        <div class="flex shrink-0 items-center gap-0.5">
          <IconButton
            :label="t('script.shell.characters.relations.editAriaLabel', { name: otherCharacter(relation)?.name ?? '' })"
            class="size-8"
            @click="emit('edit', relation)"
          >
            <Pencil class="size-3.5" :stroke-width="1.8" />
          </IconButton>
          <IconButton
            :label="t('script.shell.characters.relations.deleteAriaLabel', { name: otherCharacter(relation)?.name ?? '' })"
            class="size-8"
            @click="emit('remove', relation)"
          >
            <Trash2 class="size-3.5" :stroke-width="1.8" />
          </IconButton>
        </div>
      </li>
    </ul>
  </Card>
</template>
