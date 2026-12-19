<script setup lang="ts">
/**
 * Relationship sub-page: outgoing/incoming lists plus the add/edit dialog (direction selectable) and
 * deletion confirmation. The parent shell owns the loaded relation list and applies emitted changes.
 */

import type { ScriptCharacterDto, ScriptCharacterRelationDto } from '@shared/types'
import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import ConfirmDialog from '@renderer/components/ui/ConfirmDialog.vue'
import Field from '@renderer/components/ui/Field.vue'
import Input from '@renderer/components/ui/Input.vue'
import Modal from '@renderer/components/ui/Modal.vue'
import Select from '@renderer/components/ui/Select.vue'
import Textarea from '@renderer/components/ui/Textarea.vue'
import { useToast } from '@renderer/composables/useToast'
import { call } from '@renderer/lib/api'
import { characterSaveError } from '@renderer/lib/character-errors'
import { SCRIPT_RELATION_LABEL_MAX_LENGTH, SCRIPT_RELATION_NOTE_MAX_LENGTH } from '@shared/types'
import { checkScriptBody, checkScriptLine } from '@shared/utils/script-text'
import { Loader2, Plus } from 'lucide-vue-next'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import CharacterRelationList from './CharacterRelationList.vue'

const props = defineProps<{
  scriptId: string
  character: ScriptCharacterDto
  characters: ScriptCharacterDto[]
  relations: ScriptCharacterRelationDto[]
}>()

const emit = defineEmits<{
  upsert: [relation: ScriptCharacterRelationDto]
  remove: [relationId: string]
}>()

const { t } = useI18n()
const toast = useToast()

const outgoing = computed(() => props.relations.filter(relation => relation.fromCharacterId === props.character.id))
const incoming = computed(() => props.relations.filter(relation => relation.toCharacterId === props.character.id))

const dialogOpen = ref(false)
const editingId = ref<string | null>(null)
const direction = ref<string>('outgoing')
const otherId = ref('')
const label = ref('')
const note = ref('')
const touched = ref(false)
const saving = ref(false)
const serverError = ref('')

const otherCharacters = computed(() => props.characters.filter(item => item.id !== props.character.id))
const otherOptions = computed(() => otherCharacters.value.map(item => ({
  value: item.id,
  label: item.name,
})))
const directionOptions = computed(() => [
  {
    value: 'outgoing',
    label: t('script.shell.characters.relations.directionOutgoing', { name: props.character.name }),
  },
  {
    value: 'incoming',
    label: t('script.shell.characters.relations.directionIncoming', { name: props.character.name }),
  },
])

const labelCheck = computed(() => checkScriptLine(label.value, { maxLength: SCRIPT_RELATION_LABEL_MAX_LENGTH }))
const noteCheck = computed(() => checkScriptBody(note.value, { maxLength: SCRIPT_RELATION_NOTE_MAX_LENGTH }))

const localError = computed(() => {
  if (!touched.value) {
    return ''
  }
  if (!otherId.value) {
    return t('script.shell.characters.relations.targetRequired')
  }
  if (!labelCheck.value.ok) {
    return labelCheck.value.reason === 'required'
      ? t('script.shell.characters.relations.relationRequired')
      : t('script.shell.characters.bio.tooLong')
  }
  if (!noteCheck.value.ok) {
    return t('script.shell.characters.bio.tooLong')
  }
  return ''
})

const displayError = computed(() => localError.value || serverError.value)

watch([otherId, label, note], () => {
  serverError.value = ''
})

function resetForm(): void {
  editingId.value = null
  direction.value = 'outgoing'
  otherId.value = ''
  label.value = ''
  note.value = ''
  touched.value = false
  serverError.value = ''
}

async function openAdd(): Promise<void> {
  resetForm()
  dialogOpen.value = true
  await nextTick()
  touched.value = false
}

async function openEdit(relation: ScriptCharacterRelationDto): Promise<void> {
  resetForm()
  editingId.value = relation.id
  const isOutgoing = relation.fromCharacterId === props.character.id
  direction.value = isOutgoing ? 'outgoing' : 'incoming'
  otherId.value = isOutgoing ? relation.toCharacterId : relation.fromCharacterId
  label.value = relation.relation
  note.value = relation.note
  dialogOpen.value = true
  await nextTick()
  touched.value = false
}

function closeDialog(): void {
  if (saving.value) {
    return
  }
  dialogOpen.value = false
  serverError.value = ''
}

async function submit(): Promise<void> {
  touched.value = true
  if (saving.value || !otherId.value || !labelCheck.value.ok || !noteCheck.value.ok) {
    return
  }
  const current = props.character.id
  const other = otherId.value
  const isOutgoing = direction.value === 'outgoing'
  saving.value = true
  serverError.value = ''
  try {
    const saved = await call(window.api.characters.saveRelation(props.scriptId, {
      ...(editingId.value
        ? { id: editingId.value }
        : {}),
      fromCharacterId: isOutgoing ? current : other,
      toCharacterId: isOutgoing ? other : current,
      relation: labelCheck.value.value,
      note: noteCheck.value.value,
    }))
    emit('upsert', saved)
    dialogOpen.value = false
    toast.show({
      tone: 'success',
      title: t('script.shell.characters.relations.saved'),
    })
  }
  catch (cause) {
    serverError.value = characterSaveError(cause, {
      required: t('script.shell.characters.relations.relationRequired'),
      tooLong: t('script.shell.characters.bio.tooLong'),
      fallback: t('script.shell.characters.relations.saveError'),
    })
  }
  finally {
    saving.value = false
  }
}

const deleteTarget = ref<ScriptCharacterRelationDto | null>(null)
const deleteBusy = ref(false)
const deleteError = ref('')

function openDelete(relation: ScriptCharacterRelationDto): void {
  deleteError.value = ''
  deleteTarget.value = relation
}

function closeDelete(): void {
  if (deleteBusy.value) {
    return
  }
  deleteTarget.value = null
  deleteError.value = ''
}

function nameOf(id: string): string {
  return props.characters.find(item => item.id === id)?.name ?? ''
}

async function confirmDelete(): Promise<void> {
  const target = deleteTarget.value
  if (!target || deleteBusy.value) {
    return
  }
  deleteBusy.value = true
  deleteError.value = ''
  try {
    await call(window.api.characters.removeRelation(props.scriptId, target.id))
    emit('remove', target.id)
    deleteTarget.value = null
    toast.show({
      tone: 'success',
      title: t('script.shell.characters.relations.deleted'),
    })
  }
  catch {
    deleteError.value = t('script.shell.characters.relations.deleteError')
  }
  finally {
    deleteBusy.value = false
  }
}
</script>

<template>
  <section class="flex flex-col gap-5">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="min-w-0">
        <h2 class="text-[14px] font-semibold text-ink">
          {{ t('script.shell.characters.relations.title') }}
        </h2>
        <p class="mt-1 max-w-2xl text-[12px] leading-5 text-muted">
          {{ t('script.shell.characters.relations.description') }}
        </p>
      </div>
      <Button variant="primary" size="sm" @click="openAdd">
        <Plus class="size-3.5" :stroke-width="1.8" />
        {{ t('script.shell.characters.relations.add') }}
      </Button>
    </div>

    <CharacterRelationList
      :title="t('script.shell.characters.relations.outgoing')"
      :empty-text="t('script.shell.characters.relations.emptyOutgoing')"
      :relations="outgoing"
      :characters="props.characters"
      direction="outgoing"
      @edit="openEdit"
      @remove="openDelete"
    />

    <CharacterRelationList
      :title="t('script.shell.characters.relations.incoming')"
      :empty-text="t('script.shell.characters.relations.emptyIncoming')"
      :relations="incoming"
      :characters="props.characters"
      direction="incoming"
      @edit="openEdit"
      @remove="openDelete"
    />

    <Modal
      :open="dialogOpen"
      :title="editingId
        ? t('script.shell.characters.relations.dialogEditTitle')
        : t('script.shell.characters.relations.dialogAddTitle')"
      size="sm"
      :dismissible="!saving"
      :close="!saving"
      @update:open="(value) => { if (!value) closeDialog() }"
    >
      <div class="flex flex-col gap-3">
        <Alert
          v-if="otherCharacters.length === 0"
          tone="info"
          inline
          :message="t('script.shell.characters.relations.noOtherCharacters')"
        />
        <Field for-id="character-relation-direction" :label="t('script.shell.characters.relations.directionLabel')">
          <Select
            id="character-relation-direction"
            v-model="direction"
            :options="directionOptions"
            :aria-label="t('script.shell.characters.relations.directionLabel')"
          />
        </Field>
        <Field for-id="character-relation-target" :label="t('script.shell.characters.relations.targetLabel')">
          <Select
            id="character-relation-target"
            v-model="otherId"
            :options="otherOptions"
            :placeholder="t('script.shell.characters.relations.targetPlaceholder')"
            :aria-label="t('script.shell.characters.relations.targetLabel')"
          />
        </Field>
        <Field for-id="character-relation-label" :label="t('script.shell.characters.relations.relationLabel')">
          <Input
            id="character-relation-label"
            v-model="label"
            :maxlength="SCRIPT_RELATION_LABEL_MAX_LENGTH"
            :placeholder="t('script.shell.characters.relations.relationPlaceholder')"
            :invalid="Boolean(localError)"
            :disabled="saving"
          />
        </Field>
        <Field for-id="character-relation-note" :label="t('script.shell.characters.relations.noteLabel')">
          <Textarea
            id="character-relation-note"
            v-model="note"
            :rows="4"
            :maxlength="SCRIPT_RELATION_NOTE_MAX_LENGTH"
            :placeholder="t('script.shell.characters.relations.notePlaceholder')"
            :disabled="saving"
          />
        </Field>
        <Alert v-if="displayError" tone="error" inline :message="displayError" />
      </div>

      <template #footer="{ close }">
        <Button variant="ghost" size="sm" :disabled="saving" @click="close">
          {{ t('script.shell.common.cancel') }}
        </Button>
        <Button
          variant="primary"
          size="sm"
          :disabled="saving || otherCharacters.length === 0 || Boolean(localError)"
          @click="submit"
        >
          <Loader2 v-if="saving" class="size-3.5 animate-spin" />
          {{ t('script.shell.characters.relations.save') }}
        </Button>
      </template>
    </Modal>

    <ConfirmDialog
      :open="deleteTarget !== null"
      :title="t('script.shell.characters.relations.deleteTitle')"
      :message="t('script.shell.characters.relations.deleteMessage', {
        from: deleteTarget ? nameOf(deleteTarget.fromCharacterId) : '',
        to: deleteTarget ? nameOf(deleteTarget.toCharacterId) : '',
        relation: deleteTarget?.relation ?? '',
      })"
      :confirm-text="t('script.shell.characters.relations.confirm')"
      :loading="deleteBusy"
      :error="deleteError"
      @update:open="(value) => { if (!value) closeDelete() }"
      @confirm="confirmDelete"
    />
  </section>
</template>
