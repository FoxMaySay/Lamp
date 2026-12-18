<script setup lang="ts">
/**
 * Library: filterable draft list plus a detail drawer.
 *
 * Importing an outline is the only path here that touches the main process: it reuses the
 * text-file dialog and turns the picked file into a new draft row.
 */

import type { ScriptDraft } from '@renderer/data/demo'
import Badge from '@renderer/components/ui/Badge.vue'
import Button from '@renderer/components/ui/Button.vue'
import Card from '@renderer/components/ui/Card.vue'
import EmptyState from '@renderer/components/ui/EmptyState.vue'
import Input from '@renderer/components/ui/Input.vue'
import SegmentedControl from '@renderer/components/ui/SegmentedControl.vue'
import { useToast } from '@renderer/composables/useToast'
import { drafts as sampleDrafts } from '@renderer/data/demo'
import { ArrowUpRight, FileText, FolderOpen, Search, Trash2, Upload } from 'lucide-vue-next'
import {
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'

const toast = useToast()
const router = useRouter()

const list = ref<ScriptDraft[]>(sampleDrafts.map(draft => ({ ...draft })))
const keyword = ref('')
const filter = ref<'all' | 'draft' | 'ready'>('all')
const selectedId = ref<string | null>(null)
const importing = ref(false)

const filterOptions = [
  { value: 'all', label: '全部' },
  { value: 'draft', label: '草稿' },
  { value: 'ready', label: '已完稿' },
]

const visibleDrafts = computed(() => {
  const term = keyword.value.trim().toLowerCase()
  return list.value.filter((draft) => {
    const matchesFilter = filter.value === 'all' || draft.status === filter.value
    const matchesTerm
      = !term
        || `${draft.title}${draft.synopsis}${draft.genre}`.toLowerCase().includes(term)
    return matchesFilter && matchesTerm
  })
})

const selected = computed(() => list.value.find(draft => draft.id === selectedId.value) ?? null)

function fileNameOf(path: string): string {
  const segments = path.split(/[\\/]/)
  return segments[segments.length - 1] ?? path
}

async function importOutline(): Promise<void> {
  if (importing.value) {
    return
  }
  importing.value = true
  try {
    const result = await window.api.openTextFile()
    if (result.canceled) {
      return
    }
    const title = result.filePath
      ? fileNameOf(result.filePath)
      : '未命名大纲'
    const preview = (result.content ?? '').replace(/\s+/g, ' ').slice(0, 60)
    const draft: ScriptDraft = {
      id: `draft-import-${Date.now()}`,
      title,
      synopsis: preview || '导入的大纲还没有正文。',
      genre: '导入',
      episodes: 0,
      updatedAt: '刚刚',
      status: 'draft',
    }
    list.value = [draft, ...list.value]
    selectedId.value = draft.id
    toast.show({ tone: 'success', title: '已导入大纲', description: result.filePath })
  }
  catch (cause) {
    toast.show({
      tone: 'error',
      title: '导入失败',
      description: cause instanceof Error
        ? cause.message
        : String(cause),
    })
  }
  finally {
    importing.value = false
  }
}

function removeSelected(): void {
  if (!selected.value) {
    return
  }
  const title = selected.value.title
  list.value = list.value.filter(draft => draft.id !== selected.value?.id)
  selectedId.value = null
  toast.show({ tone: 'info', title: '已移除', description: `《${title}》已从本地列表中移除` })
}

function continueInStudio(): void {
  selectedId.value = null
  void router.push('/studio')
}
</script>

<template>
  <div class="h-full overflow-y-auto">
    <div class="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <section class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="text-[11px] tracking-[0.16em] text-accent uppercase">
            脚本库
          </p>
          <h1 class="mt-2 font-display text-[34px] leading-tight text-ink">
            所有草稿都在这里
          </h1>
          <p class="mt-1.5 text-[13px] text-muted">
            共 {{ list.length }} 个项目，其中 {{ list.filter((d) => d.status === 'ready').length }} 个已完稿。
          </p>
        </div>
        <Button variant="primary" size="md" :disabled="importing" @click="importOutline">
          <Upload class="size-4" />
          {{ importing ? '选择文件中…' : '导入本地大纲' }}
        </Button>
      </section>

      <div class="flex flex-wrap items-center gap-3">
        <div class="relative min-w-64 flex-1">
          <Search class="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted" />
          <Input v-model="keyword" placeholder="搜索标题、梗概或题材" class="pl-8" />
        </div>
        <SegmentedControl v-model="filter" :options="filterOptions" aria-label="按状态筛选" />
      </div>

      <Card v-if="visibleDrafts.length" :padded="false" class="overflow-hidden">
        <ul class="divide-y divide-line">
          <li v-for="draft in visibleDrafts" :key="draft.id">
            <button
              type="button"
              class="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-surface-2"
              @click="selectedId = draft.id"
            >
              <div class="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-2 text-muted">
                <FileText class="size-4" />
              </div>
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex items-center gap-2">
                  <p class="truncate text-[13.5px] font-medium text-ink">
                    {{ draft.title }}
                  </p>
                  <Badge :variant="draft.status === 'ready' ? 'success' : 'neutral'">
                    {{ draft.status === 'ready' ? '已完稿' : '草稿' }}
                  </Badge>
                </div>
                <p class="truncate text-[12px] text-muted">
                  {{ draft.synopsis }}
                </p>
              </div>
              <div class="hidden shrink-0 items-center gap-4 text-[11.5px] text-muted sm:flex">
                <span class="rounded border border-line px-1.5 py-0.5">{{ draft.genre }}</span>
                <span class="font-mono">{{ draft.episodes ? `${draft.episodes} 集` : '未定集数' }}</span>
                <span class="w-24 text-right">{{ draft.updatedAt }}</span>
              </div>
              <ArrowUpRight class="size-4 shrink-0 text-muted" />
            </button>
          </li>
        </ul>
      </Card>

      <EmptyState
        v-else
        title="没有匹配的项目"
        description="换个关键词，或清空筛选条件后再看看。"
      >
        <template #icon>
          <Search class="size-4" />
        </template>
        <template #action>
          <Button
            variant="outline"
            size="sm"
            @click="
              keyword = '';
              filter = 'all'
            "
          >
            清空筛选
          </Button>
        </template>
      </EmptyState>
    </div>

    <DialogRoot :open="selected !== null" @update:open="(open) => !open && (selectedId = null)">
      <DialogPortal>
        <DialogOverlay class="fixed inset-0 z-40 bg-backdrop backdrop-blur-[1px]" />
        <DialogContent
          class="fixed inset-y-0 right-0 z-50 flex w-[min(420px,100vw)] flex-col border-l border-line bg-surface shadow-overlay data-[state=open]:animate-slide-in"
        >
          <template v-if="selected">
            <div class="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
              <div class="min-w-0">
                <DialogTitle class="truncate text-[15px] font-semibold text-ink">
                  {{ selected.title }}
                </DialogTitle>
                <DialogDescription class="mt-1 text-[11.5px] text-muted">
                  {{ selected.genre }} · {{ selected.episodes ? `${selected.episodes} 集` : '未定集数' }} ·
                  更新于 {{ selected.updatedAt }}
                </DialogDescription>
              </div>
              <Badge :variant="selected.status === 'ready' ? 'success' : 'neutral'">
                {{ selected.status === 'ready' ? '已完稿' : '草稿' }}
              </Badge>
            </div>

            <div class="flex-1 space-y-5 overflow-y-auto px-5 py-4">
              <div class="space-y-1.5">
                <p class="text-[11px] tracking-[0.12em] text-muted uppercase">
                  一句话梗概
                </p>
                <p class="text-[13px] leading-6 text-ink">
                  {{ selected.synopsis }}
                </p>
              </div>
              <div class="space-y-1.5">
                <p class="text-[11px] tracking-[0.12em] text-muted uppercase">
                  下一步
                </p>
                <p class="text-[12.5px] leading-6 text-ink-soft">
                  在创作台继续扩写分集结构，或导入本地大纲替换当前版本。编辑器与版本历史尚未接入。
                </p>
              </div>
            </div>

            <div class="flex items-center gap-2 border-t border-line px-5 py-3">
              <Button variant="primary" size="sm" @click="continueInStudio">
                <ArrowUpRight class="size-3.5" />
                去创作台
              </Button>
              <Button variant="ghost" size="sm" @click="toast.show({ tone: 'info', title: '暂未开放' })">
                <FolderOpen class="size-3.5" />
                打开目录
              </Button>
              <Button variant="danger" size="sm" class="ml-auto" @click="removeSelected">
                <Trash2 class="size-3.5" />
                移除
              </Button>
            </div>
          </template>
        </DialogContent>
      </DialogPortal>
    </DialogRoot>
  </div>
</template>
