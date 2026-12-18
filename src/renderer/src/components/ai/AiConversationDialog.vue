<script setup lang="ts">
/**
 * Conversation history of one script: switch, rename, delete, start a new one.
 *
 * Renaming happens inline in the row and deleting asks once in the row itself instead of stacking a
 * second dialog on top of this one.
 */

import type { ScriptAiConversation } from '@renderer/types/script-ai'
import Button from '@renderer/components/ui/Button.vue'
import Input from '@renderer/components/ui/Input.vue'
import Modal from '@renderer/components/ui/Modal.vue'
import { Pencil, Plus, Trash2 } from 'lucide-vue-next'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  open: boolean
  conversations: ScriptAiConversation[]
  activeId: string | null
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  'select': [id: string]
  'create': []
  'rename': [id: string, title: string]
  'delete': [id: string]
}>()

const editingId = ref('')
const draftTitle = ref('')
const confirmingId = ref('')

const { t } = useI18n()

function titleOf(conversation: ScriptAiConversation): string {
  return conversation.title || t('script.editor.ai.untitledConversation')
}

function formatTime(value: number): string {
  const date = new Date(value)
  const pad = (part: number): string => String(part).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function select(conversation: ScriptAiConversation): void {
  if (editingId.value !== '' || confirmingId.value !== '')
    return
  emit('select', conversation.id)
  emit('update:open', false)
}

function resetRowState(): void {
  editingId.value = ''
  draftTitle.value = ''
  confirmingId.value = ''
}

function startRename(conversation: ScriptAiConversation): void {
  resetRowState()
  editingId.value = conversation.id
  draftTitle.value = conversation.title
}

function commitRename(): void {
  if (editingId.value !== '')
    emit('rename', editingId.value, draftTitle.value)
  resetRowState()
}

function startDelete(id: string): void {
  resetRowState()
  confirmingId.value = id
}

function commitDelete(id: string): void {
  resetRowState()
  emit('delete', id)
}

watch(() => props.open, (open) => {
  if (!open)
    resetRowState()
})
</script>

<template>
  <Modal
    :open="open"
    :title="$t('script.editor.ai.history')"
    size="sm"
    @update:open="emit('update:open', $event)"
  >
    <div class="-mt-2">
      <Button variant="primary" size="sm" class="w-full" @click="emit('create')">
        <Plus class="size-4" :stroke-width="1.8" aria-hidden="true" />
        {{ $t('script.editor.ai.newConversation') }}
      </Button>

      <p v-if="conversations.length === 0" class="mt-6 text-center text-[13px] text-muted">
        {{ $t('script.editor.ai.conversationEmpty') }}
      </p>

      <ul v-else class="mt-3 max-h-[22rem] space-y-1 overflow-y-auto">
        <li
          v-for="conversation in conversations"
          :key="conversation.id"
          class="rounded-lg border transition-colors"
          :class="conversation.id === activeId ? 'border-accent-line bg-accent-soft/50' : 'border-line bg-surface'"
        >
          <div v-if="editingId === conversation.id" class="flex items-center gap-2 p-2">
            <Input
              v-model="draftTitle"
              class="min-w-0 flex-1"
              :maxlength="60"
              :placeholder="$t('script.editor.ai.renameConversation')"
              :aria-label="$t('script.editor.ai.renameConversation')"
              @keydown.enter.prevent="commitRename"
              @keydown.esc.prevent="resetRowState"
            />
            <Button variant="ghost" size="sm" class="h-7 px-2 text-[12px]" @click="commitRename">
              {{ $t('script.editor.ai.saveRename') }}
            </Button>
          </div>

          <div v-else-if="confirmingId === conversation.id" class="flex items-center gap-2 p-2">
            <span class="min-w-0 flex-1 truncate text-[13px] text-ink-soft">
              {{ $t('script.editor.ai.deleteConversationConfirm') }}
            </span>
            <Button variant="ghost" size="sm" class="h-7 px-2 text-[12px]" @click="resetRowState">
              {{ $t('script.editor.ai.cancel') }}
            </Button>
            <Button variant="ghost" size="sm" class="h-7 px-2 text-[12px] text-danger" @click="commitDelete(conversation.id)">
              {{ $t('script.editor.ai.delete') }}
            </Button>
          </div>

          <div v-else class="group flex items-center gap-1">
            <button
              type="button"
              class="min-w-0 flex-1 cursor-pointer px-2.5 py-2 text-left"
              :aria-current="conversation.id === activeId ? 'true' : undefined"
              @click="select(conversation)"
            >
              <span class="block truncate text-[13px] font-medium text-ink">{{ titleOf(conversation) }}</span>
              <span class="mt-0.5 block text-[12px] text-muted">
                {{ formatTime(conversation.updatedAt) }} · {{ $t('script.editor.ai.messageCount', { count: conversation.messages.length }) }}
              </span>
            </button>
            <button
              type="button"
              class="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink"
              :aria-label="$t('script.editor.ai.renameConversation')"
              @click="startRename(conversation)"
            >
              <Pencil class="size-3.5" :stroke-width="1.8" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="mr-1 inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-danger"
              :aria-label="$t('script.editor.ai.deleteConversation')"
              @click="startDelete(conversation.id)"
            >
              <Trash2 class="size-3.5" :stroke-width="1.8" aria-hidden="true" />
            </button>
          </div>
        </li>
      </ul>
    </div>
  </Modal>
</template>
