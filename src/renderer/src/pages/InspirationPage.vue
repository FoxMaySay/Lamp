<script setup lang="ts">
/**
 * Inspiration page: a masonry board of sticky notes with a 2/3/4 column switch, inline editing,
 * deletion and drag-to-resize heights persisted through the local note store.
 */

import type { NoteDto } from '@shared/types'
import NoteCard from '@renderer/components/notes/NoteCard.vue'
import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import ConfirmDialog from '@renderer/components/ui/ConfirmDialog.vue'
import EmptyState from '@renderer/components/ui/EmptyState.vue'
import SegmentedControl from '@renderer/components/ui/SegmentedControl.vue'
import { useNotes } from '@renderer/composables/useNotes'
import { useToast } from '@renderer/composables/useToast'
import { NOTE_HEIGHT_DEFAULT } from '@shared/types'
import { useStorage } from '@vueuse/core'
import { Lightbulb, Plus, RefreshCw } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

type ColumnCount = '2' | '3' | '4'

const { t } = useI18n()
const toast = useToast()
const { notes, loading, error, load, create, update, remove } = useNotes()

const storedColumns = useStorage<string>('lamp:inspiration-columns', '3')
const columns = computed<ColumnCount>({
  get: () => (storedColumns.value === '2' || storedColumns.value === '4'
    ? storedColumns.value
    : '3'),
  set: (value) => {
    storedColumns.value = value
  },
})

const columnOptions = computed(() => [
  {
    value: '2',
    label: t('app.inspiration.columns2'),
  },
  {
    value: '3',
    label: t('app.inspiration.columns3'),
  },
  {
    value: '4',
    label: t('app.inspiration.columns4'),
  },
])

const boardClass = computed(() => ({
  2: 'columns-2',
  3: 'columns-3',
  4: 'columns-4',
})[columns.value])

const editingId = ref<string | null>(null)
const creating = ref(false)
const deleteTarget = ref<NoteDto | null>(null)
const deleteOpen = ref(false)
const deleteError = ref('')
const deleting = ref(false)

onMounted(() => {
  void load()
})

function showFailure(cause: unknown): void {
  toast.show({
    tone: 'error',
    title: t('app.inspiration.opFailed'),
    description: cause instanceof Error
      ? cause.message
      : String(cause),
  })
}

async function addNote(): Promise<void> {
  if (creating.value) {
    return
  }
  creating.value = true
  try {
    const created = await create({ height: NOTE_HEIGHT_DEFAULT })
    editingId.value = created.id
  }
  catch (cause) {
    showFailure(cause)
  }
  finally {
    creating.value = false
  }
}

async function saveNote(note: NoteDto, content: string): Promise<void> {
  if (content === note.content) {
    if (editingId.value === note.id) {
      editingId.value = null
    }
    return
  }
  try {
    await update(note.id, { content })
    if (editingId.value === note.id) {
      editingId.value = null
    }
  }
  catch (cause) {
    showFailure(cause)
  }
}

function cancelEdit(): void {
  editingId.value = null
}

async function resizeNote(note: NoteDto, height: number): Promise<void> {
  notes.value = notes.value.map(item => item.id === note.id
    ? { ...item, height }
    : item)
  try {
    await update(note.id, { height })
  }
  catch (cause) {
    showFailure(cause)
    await load()
  }
}

async function removeNote(target: NoteDto): Promise<void> {
  deleting.value = true
  deleteError.value = ''
  try {
    await remove(target.id)
    if (editingId.value === target.id) {
      editingId.value = null
    }
    deleteOpen.value = false
    deleteTarget.value = null
    toast.show({
      tone: 'success',
      title: t('app.inspiration.deleted'),
    })
  }
  catch (cause) {
    deleteError.value = cause instanceof Error
      ? cause.message
      : String(cause)
    if (!deleteOpen.value) {
      showFailure(cause)
    }
  }
  finally {
    deleting.value = false
  }
}

function requestDelete(note: NoteDto): void {
  if (note.content.trim() === '') {
    void removeNote(note)
    return
  }
  deleteTarget.value = note
  deleteError.value = ''
  deleteOpen.value = true
}

async function confirmDelete(): Promise<void> {
  const target = deleteTarget.value
  if (!target || deleting.value) {
    return
  }
  await removeNote(target)
}
</script>

<template>
  <div class="flex h-full flex-col overflow-hidden">
    <div class="mx-auto flex min-h-0 w-full max-w-[1440px] flex-1 flex-col gap-5 px-8 py-7">
      <header class="flex shrink-0 flex-wrap items-end justify-between gap-3">
        <div class="min-w-0">
          <p class="text-[11px] font-medium tracking-[0.16em] text-muted uppercase">
            {{ t('app.inspiration.kicker') }}
          </p>
          <h1 class="mt-1 font-display text-[22px] leading-tight text-ink">
            {{ t('app.inspiration.title') }}
          </h1>
          <p class="mt-1 text-[12.5px] leading-5 text-muted">
            {{ t('app.inspiration.description') }}
          </p>
        </div>

        <div class="flex shrink-0 items-center gap-2.5">
          <SegmentedControl
            v-model="columns"
            :options="columnOptions"
            :aria-label="t('app.inspiration.columnsAria')"
            size="sm"
          />
          <Button variant="primary" size="sm" :disabled="creating" @click="addNote">
            <Plus class="size-4" :stroke-width="1.8" />
            {{ t('app.inspiration.add') }}
          </Button>
        </div>
      </header>

      <div class="min-h-0 flex-1 overflow-y-auto pr-1">
        <div v-if="loading && notes.length === 0" class="text-[13px] text-muted">
          {{ t('app.common.loading') }}
        </div>

        <Alert
          v-else-if="error"
          tone="error"
          :title="t('app.inspiration.loadError')"
          :message="error"
        >
          <Button variant="outline" size="sm" class="mt-3" @click="load">
            <RefreshCw class="size-3.5" :stroke-width="1.8" />
            {{ t('app.inspiration.retry') }}
          </Button>
        </Alert>

        <EmptyState
          v-else-if="notes.length === 0"
          :title="t('app.inspiration.emptyTitle')"
          :description="t('app.inspiration.emptyDescription')"
        >
          <template #icon>
            <Lightbulb class="size-[18px]" :stroke-width="1.8" />
          </template>
          <template #action>
            <Button variant="primary" size="sm" :disabled="creating" @click="addNote">
              <Plus class="size-4" :stroke-width="1.8" />
              {{ t('app.inspiration.add') }}
            </Button>
          </template>
        </EmptyState>

        <div v-else class="gap-4" :class="[boardClass]">
          <div v-for="note in notes" :key="note.id" class="mb-4 break-inside-avoid">
            <NoteCard
              :note="note"
              :editing="editingId === note.id"
              @edit="editingId = note.id"
              @save="content => saveNote(note, content)"
              @cancel="cancelEdit"
              @remove="requestDelete(note)"
              @resize="height => resizeNote(note, height)"
            />
          </div>
        </div>
      </div>
    </div>

    <ConfirmDialog
      v-model:open="deleteOpen"
      :title="t('app.inspiration.confirmDelete.title')"
      :message="t('app.inspiration.confirmDelete.message')"
      :confirm-text="t('app.inspiration.confirmDelete.confirm')"
      :loading="deleting"
      :error="deleteError"
      @confirm="confirmDelete"
    />
  </div>
</template>
