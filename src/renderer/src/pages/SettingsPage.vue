<script setup lang="ts">
/**
 * Settings: appearance, persisted composer defaults, and runtime facts from the main process.
 *
 * Every control has a real effect (theme class, stored defaults, clipboard, shell open); there are
 * no decorative toggles.
 */

import type { ThemePreference } from '@renderer/composables/useAppearance'
import Badge from '@renderer/components/ui/Badge.vue'
import Button from '@renderer/components/ui/Button.vue'
import Card from '@renderer/components/ui/Card.vue'
import Field from '@renderer/components/ui/Field.vue'
import SegmentedControl from '@renderer/components/ui/SegmentedControl.vue'
import Select from '@renderer/components/ui/Select.vue'
import { useAppearance } from '@renderer/composables/useAppearance'
import { usePreferences } from '@renderer/composables/usePreferences'
import { useRuntimeInfo } from '@renderer/composables/useRuntimeInfo'
import { useToast } from '@renderer/composables/useToast'
import { episodeOptions, genreOptions } from '@renderer/data/demo'
import { Check, Copy, FolderOpen, Info } from 'lucide-vue-next'
import { computed, onMounted } from 'vue'

const toast = useToast()
const { mode } = useAppearance()
const { genre, episodes } = usePreferences()
const { info, loading, error, load } = useRuntimeInfo()

const themeOptions: { value: ThemePreference, label: string }[] = [
  { value: 'auto', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
]

const genreSelect = genreOptions.map(option => ({ value: option, label: option }))
const episodeSelect = episodeOptions.map(option => ({
  value: String(option),
  label: `${option} 集`,
}))

const episodeModel = computed({
  get: () => String(episodes.value),
  set: (value: string) => {
    episodes.value = Number(value)
  },
})

const runtimeRows = computed(() => [
  { label: 'Electron', value: info.value?.electron ?? '—' },
  { label: 'Chromium', value: info.value?.chrome ?? '—' },
  { label: 'Node', value: info.value?.node ?? '—' },
  { label: 'V8', value: info.value?.v8 ?? '—' },
  { label: '平台', value: info.value?.platform ?? '—' },
])

const versionSummary = computed(() => {
  const app = info.value
  if (!app) {
    return 'inksss'
  }
  return `inksss ${app.appVersion} · Electron ${app.electron} · Chromium ${app.chrome} · Node ${app.node}`
})

async function copy(text: string, label: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    toast.show({ tone: 'success', title: `${label}已复制` })
  }
  catch {
    toast.show({ tone: 'error', title: '复制失败', description: '系统剪贴板不可用' })
  }
}

async function openUserData(): Promise<void> {
  try {
    await window.api.openUserData()
  }
  catch (cause) {
    toast.show({
      tone: 'error',
      title: '打开目录失败',
      description: cause instanceof Error
        ? cause.message
        : String(cause),
    })
  }
}

onMounted(() => {
  void load()
})
</script>

<template>
  <div class="h-full overflow-y-auto">
    <div class="mx-auto flex max-w-3xl flex-col gap-6 px-8 py-8">
      <section>
        <p class="text-[11px] tracking-[0.16em] text-accent uppercase">
          设置
        </p>
        <h1 class="mt-2 font-display text-[34px] leading-tight text-ink">
          把工作台调成顺手的形状
        </h1>
        <p class="mt-1.5 text-[13px] text-muted">
          外观与默认参数保存在本机；运行环境信息来自 Electron 主进程。
        </p>
      </section>

      <Card class="flex flex-col gap-4">
        <div class="flex items-start justify-between gap-4">
          <div>
            <h2 class="text-[13px] font-semibold text-ink">
              外观
            </h2>
            <p class="mt-1 text-[12px] leading-5 text-muted">
              深色模式在夜间写作时对比更低，跟随系统会随操作系统设置自动切换。
            </p>
          </div>
          <Badge variant="outline">
            本地保存
          </Badge>
        </div>
        <SegmentedControl v-model="mode" :options="themeOptions" aria-label="主题偏好" />
      </Card>

      <Card class="flex flex-col gap-4">
        <div>
          <h2 class="text-[13px] font-semibold text-ink">
            创作默认值
          </h2>
          <p class="mt-1 text-[12px] leading-5 text-muted">
            新建会话时自动填入题材与集数，仍可在创作台临时修改。
          </p>
        </div>
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="默认题材" for-id="default-genre">
            <Select
              id="default-genre"
              v-model="genre"
              :options="genreSelect"
              aria-label="默认题材"
            />
          </Field>
          <Field label="默认集数" for-id="default-episodes">
            <Select
              id="default-episodes"
              v-model="episodeModel"
              :options="episodeSelect"
              aria-label="默认集数"
            />
          </Field>
        </div>
      </Card>

      <Card class="flex flex-col gap-4">
        <div class="flex items-start justify-between gap-4">
          <div>
            <h2 class="text-[13px] font-semibold text-ink">
              运行环境
            </h2>
            <p class="mt-1 text-[12px] leading-5 text-muted">
              渲染进程通过 preload 暴露的 <code class="font-mono text-[11.5px] text-ink-soft">window.api</code>
              读取，不直接接触 Node。
            </p>
          </div>
          <Badge variant="accent">
            {{ info ? '已连接' : loading ? '读取中' : error ? '读取失败' : '未连接' }}
          </Badge>
        </div>

        <dl class="grid grid-cols-2 gap-x-6 gap-y-2">
          <div
            v-for="row in runtimeRows"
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

        <div class="space-y-2">
          <p class="text-[11px] tracking-[0.12em] text-muted uppercase">
            用户数据目录
          </p>
          <p class="font-mono text-[11.5px] break-all text-ink-soft">
            {{ info?.userData ?? '读取中…' }}
          </p>
          <div class="flex flex-wrap items-center gap-2 pt-1">
            <Button variant="secondary" size="sm" @click="copy(versionSummary, '版本信息')">
              <Copy class="size-3.5" />
              复制版本
            </Button>
            <Button
              variant="secondary"
              size="sm"
              :disabled="!info"
              @click="info && copy(info.userData, '目录路径')"
            >
              <Copy class="size-3.5" />
              复制路径
            </Button>
            <Button variant="outline" size="sm" @click="openUserData">
              <FolderOpen class="size-3.5" />
              打开目录
            </Button>
          </div>
        </div>
      </Card>

      <div class="flex items-start gap-2 rounded-lg border border-line bg-surface-2 px-4 py-3">
        <Info class="mt-0.5 size-3.5 shrink-0 text-muted" />
        <p class="text-[11.5px] leading-5 text-muted">
          当前版本为本地演示：生成结果为示例数据，未连接任何模型服务。接入后端后，这里会显示真实的配额与调用记录。
        </p>
        <Check class="mt-0.5 ml-auto size-3.5 shrink-0 text-accent" />
      </div>
    </div>
  </div>
</template>
