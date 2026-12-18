<script setup lang="ts">
/**
 * Studio: a one-line synopsis becomes a season skeleton.
 *
 * The generation run is a timed simulation, not a model call; everything it renders carries the
 * sample marker so the numbers never read as real results.
 */

import Badge from '@renderer/components/ui/Badge.vue'
import Button from '@renderer/components/ui/Button.vue'
import Card from '@renderer/components/ui/Card.vue'
import Field from '@renderer/components/ui/Field.vue'
import Select from '@renderer/components/ui/Select.vue'
import Textarea from '@renderer/components/ui/Textarea.vue'
import { usePreferences } from '@renderer/composables/usePreferences'
import { useToast } from '@renderer/composables/useToast'
import {
  characters,
  dialogueSample,
  drafts,
  episodeBeats,
  episodeOptions,
  generationSteps,
  genreOptions,
  hookItems,
  studioTips,
  synopsisExamples,
  toneOptions,
} from '@renderer/data/demo'
import {
  ArrowRight,
  Check,
  Clapperboard,
  Loader2,
  Quote,
  Sparkles,
  Timer,
  Users,
  Wand2,
} from 'lucide-vue-next'
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui'
import { computed, onUnmounted, ref } from 'vue'

type Stage = 'idle' | 'generating' | 'done'
type ResultTab = 'beats' | 'hooks' | 'cast' | 'dialogue'

const toast = useToast()
const preferences = usePreferences()

const synopsis = ref<string>(synopsisExamples[0])
const genre = ref<string>(preferences.genre.value)
const episodeCount = ref<string>(String(preferences.episodes.value))
const tone = ref<string>(toneOptions[0])

const stage = ref<Stage>('idle')
const stepIndex = ref(0)
const resultTab = ref<ResultTab>('beats')

let timer: number | null = null

const genreSelect = genreOptions.map(option => ({ value: option, label: option }))
const episodeSelect = episodeOptions.map(option => ({
  value: String(option),
  label: `${option} 集`,
}))
const toneSelect = toneOptions.map(option => ({ value: option, label: option }))

const resultTabs: { value: ResultTab, label: string }[] = [
  { value: 'beats', label: '分集结构' },
  { value: 'hooks', label: '剧情钩子' },
  { value: 'cast', label: '人物小传' },
  { value: 'dialogue', label: '台词样例' },
]

const progress = computed(() => Math.round(((stepIndex.value + 1) / generationSteps.length) * 100))
const canGenerate = computed(() => synopsis.value.trim().length >= 8 && stage.value !== 'generating')

const recentDrafts = drafts.slice(0, 3)

function stopTimer(): void {
  if (timer !== null) {
    window.clearInterval(timer)
    timer = null
  }
}

function finish(): void {
  stopTimer()
  stage.value = 'done'
  resultTab.value = 'beats'
  toast.show({
    tone: 'success',
    title: '整季结构已生成',
    description: `共 ${episodeCount.value} 集骨架，${characters.length} 位主要人物`,
  })
}

function generate(): void {
  if (!canGenerate.value) {
    toast.show({ tone: 'error', title: '梗概太短', description: '至少写 8 个字，才能拆出冲突。' })
    return
  }
  preferences.genre.value = genre.value
  preferences.episodes.value = Number(episodeCount.value)
  stopTimer()
  stage.value = 'generating'
  stepIndex.value = 0
  timer = window.setInterval(() => {
    if (stepIndex.value >= generationSteps.length - 1) {
      finish()
      return
    }
    stepIndex.value += 1
  }, 900)
}

function cancel(): void {
  stopTimer()
  stage.value = 'idle'
  toast.show({ tone: 'info', title: '已停止生成' })
}

function useExample(text: string): void {
  synopsis.value = text
  stage.value = 'idle'
}

onUnmounted(stopTimer)
</script>

<template>
  <div class="h-full overflow-y-auto">
    <div class="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <section class="flex items-end justify-between gap-6">
        <div>
          <p class="flex items-center gap-2 text-[11px] tracking-[0.16em] text-accent uppercase">
            <Sparkles class="size-3.5" />
            一句话成剧
          </p>
          <h1 class="mt-2 font-display text-[40px] leading-[1.05] text-ink">
            把一句话，写成一部短剧。
          </h1>
          <p class="mt-2 max-w-xl text-[13px] leading-6 text-muted">
            输入设定，生成整季结构、每集钩子与人物小传；之后每一处都可以继续改写。
          </p>
        </div>
        <Badge variant="outline" class="hidden shrink-0 sm:inline-flex">
          本地演示 · 未接入模型
        </Badge>
      </section>

      <div class="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div class="flex min-w-0 flex-col gap-6">
          <Card class="flex flex-col gap-4">
            <Field
              label="一句话梗概"
              for-id="synopsis"
              hint="身份 + 反常动作最好写在同一句里，冲突越具体，结构越稳。"
            >
              <Textarea
                id="synopsis"
                v-model="synopsis"
                :rows="3"
                placeholder="例：被合伙人踢出局的程序员，用一款失败的记账 App 反向收购了老东家。"
              />
            </Field>

            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-[11.5px] text-muted">换个说法试试</span>
              <button
                v-for="example in synopsisExamples"
                :key="example"
                type="button"
                class="max-w-56 truncate cursor-pointer rounded-full border border-line px-2.5 py-1 text-[11.5px] text-ink-soft transition-colors hover:bg-fill hover:text-ink"
                :title="example"
                @click="useExample(example)"
              >
                {{ example }}
              </button>
            </div>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="题材">
                <Select v-model="genre" :options="genreSelect" aria-label="题材" />
              </Field>
              <Field label="集数">
                <Select v-model="episodeCount" :options="episodeSelect" aria-label="集数" />
              </Field>
              <Field label="调性">
                <Select v-model="tone" :options="toneSelect" aria-label="调性" />
              </Field>
            </div>

            <div class="flex items-center justify-between gap-4 border-t border-line pt-4">
              <div class="flex items-center gap-1.5 text-[11.5px] text-muted">
                <Timer class="size-3.5" />
                <span>模拟生成约 4 秒</span>
              </div>
              <div class="flex items-center gap-2">
                <Button v-if="stage === 'generating'" variant="ghost" size="md" @click="cancel">
                  停止
                </Button>
                <Button
                  variant="primary"
                  size="lg"
                  :disabled="!canGenerate"
                  @click="generate"
                >
                  <Loader2 v-if="stage === 'generating'" class="size-4 animate-spin" />
                  <Wand2 v-else class="size-4" />
                  {{ stage === 'generating' ? '生成中…' : stage === 'done' ? '重新生成' : '生成整季脚本' }}
                </Button>
              </div>
            </div>

            <div v-if="stage === 'generating'" class="animate-fade-in space-y-3 rounded-lg bg-surface-2 p-4">
              <div class="h-1 overflow-hidden rounded-full bg-surface-3">
                <div
                  class="h-full rounded-full bg-accent transition-[width] duration-500 ease-out"
                  :style="{ width: `${progress}%` }"
                />
              </div>
              <ul class="grid grid-cols-2 gap-x-4 gap-y-1.5">
                <li
                  v-for="(step, index) in generationSteps"
                  :key="step"
                  class="flex items-center gap-2 text-[12px]"
                  :class="index <= stepIndex ? 'text-ink' : 'text-muted'"
                >
                  <Check v-if="index < stepIndex" class="size-3.5 text-accent" />
                  <span
                    v-else-if="index === stepIndex"
                    class="size-1.5 animate-pulse-soft rounded-full bg-accent"
                  />
                  <span v-else class="size-1.5 rounded-full bg-line-strong" />
                  {{ step }}
                </li>
              </ul>
            </div>
          </Card>

          <Card v-if="stage === 'done'" class="animate-rise flex flex-col gap-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-2">
                <Clapperboard class="size-4 text-accent" />
                <h2 class="text-[14px] font-semibold text-ink">
                  《逆流而上》· 整季结构
                </h2>
                <Badge variant="sample">
                  示例输出
                </Badge>
              </div>
              <p class="text-[11.5px] text-muted">
                {{ episodeCount }} 集 · {{ genre }} · {{ tone }}
              </p>
            </div>

            <TabsRoot v-model="resultTab" class="flex flex-col gap-4">
              <TabsList class="flex w-fit items-center gap-0.5 rounded-lg bg-fill p-0.5">
                <TabsTrigger
                  v-for="item in resultTabs"
                  :key="item.value"
                  :value="item.value"
                  class="rounded-md px-2.5 py-1 text-[12.5px] text-muted transition-colors hover:text-ink data-[state=active]:bg-segment data-[state=active]:text-ink data-[state=active]:shadow-soft"
                >
                  {{ item.label }}
                </TabsTrigger>
              </TabsList>

              <TabsContent value="beats" class="flex flex-col gap-2 outline-none">
                <article
                  v-for="episode in episodeBeats"
                  :key="episode.no"
                  class="group flex gap-4 rounded-lg border border-transparent px-2 py-2.5 transition-colors hover:border-line hover:bg-surface-2"
                >
                  <span class="w-8 shrink-0 pt-0.5 font-mono text-[11px] text-muted">
                    {{ String(episode.no).padStart(2, '0') }}
                  </span>
                  <div class="min-w-0 space-y-1">
                    <p class="text-[13.5px] font-medium text-ink">
                      {{ episode.title }}
                    </p>
                    <p class="text-[12.5px] leading-5 text-ink-soft">
                      {{ episode.beat }}
                    </p>
                    <p class="flex items-start gap-1.5 text-[12px] leading-5 text-accent">
                      <Sparkles class="mt-1 size-3 shrink-0" />
                      <span>{{ episode.hook }}</span>
                    </p>
                  </div>
                </article>
              </TabsContent>

              <TabsContent value="hooks" class="grid grid-cols-1 gap-3 outline-none sm:grid-cols-2">
                <article
                  v-for="hook in hookItems"
                  :key="hook.id"
                  class="flex flex-col gap-2 rounded-lg border border-line bg-surface-2 p-3.5"
                >
                  <div class="flex items-center justify-between">
                    <Badge variant="accent">
                      {{ hook.type }}
                    </Badge>
                    <span class="font-mono text-[10.5px] text-muted">{{ hook.episode }}</span>
                  </div>
                  <p class="text-[12.5px] leading-5 text-ink-soft">
                    {{ hook.text }}
                  </p>
                </article>
              </TabsContent>

              <TabsContent value="cast" class="flex flex-col gap-3 outline-none">
                <article
                  v-for="character in characters"
                  :key="character.id"
                  class="flex gap-3.5 rounded-lg border border-line bg-surface-2 p-3.5"
                >
                  <div
                    class="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft font-display text-[15px] text-accent"
                  >
                    {{ character.name.slice(0, 1) }}
                  </div>
                  <div class="min-w-0 space-y-1">
                    <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <p class="text-[13.5px] font-medium text-ink">
                        {{ character.name }}
                      </p>
                      <span class="text-[11.5px] text-muted">{{ character.role }}</span>
                      <span class="font-mono text-[10.5px] text-muted">{{ character.age }}</span>
                    </div>
                    <p class="text-[12px] text-accent">
                      {{ character.tagline }}
                    </p>
                    <p class="text-[12.5px] leading-5 text-ink-soft">
                      {{ character.bio }}
                    </p>
                  </div>
                </article>
              </TabsContent>

              <TabsContent value="dialogue" class="outline-none">
                <div class="space-y-3 rounded-lg border border-line bg-surface-2 p-4">
                  <div
                    v-for="line in dialogueSample"
                    :key="line.line"
                    class="flex flex-col gap-0.5"
                  >
                    <span class="font-mono text-[10.5px] tracking-[0.1em] text-accent uppercase">
                      {{ line.speaker }}
                    </span>
                    <p class="flex items-start gap-1.5 text-[13px] leading-6 text-ink">
                      <Quote class="mt-1.5 size-3 shrink-0 text-muted" />
                      <span>{{ line.line }}</span>
                    </p>
                  </div>
                </div>
              </TabsContent>
            </TabsRoot>
          </Card>

          <Card
            v-else
            class="flex flex-col items-center gap-2 rounded-card border border-dashed border-line bg-transparent py-10 text-center shadow-none"
          >
            <div class="grid size-9 place-items-center rounded-full bg-surface-2 text-muted">
              <Clapperboard class="size-4" />
            </div>
            <p class="text-[13px] text-ink">
              还没有生成结果
            </p>
            <p class="max-w-sm text-[12px] leading-5 text-muted">
              填好梗概与参数后点击「生成整季脚本」，这里会出现分集结构、钩子、人物与台词样例。
            </p>
          </Card>
        </div>

        <aside class="flex min-w-0 flex-col gap-6">
          <Card class="flex flex-col gap-3">
            <h2 class="text-[13px] font-semibold text-ink">
              创作提示
            </h2>
            <ol class="flex flex-col gap-3">
              <li v-for="(tip, index) in studioTips" :key="tip" class="flex gap-2.5">
                <span
                  class="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border border-line font-mono text-[9.5px] text-muted"
                >
                  {{ index + 1 }}
                </span>
                <p class="text-[12px] leading-5 text-ink-soft">
                  {{ tip }}
                </p>
              </li>
            </ol>
          </Card>

          <Card class="flex flex-col gap-3">
            <div class="flex items-center justify-between">
              <h2 class="text-[13px] font-semibold text-ink">
                继续写作
              </h2>
              <RouterLink
                to="/library"
                class="flex items-center gap-1 text-[11.5px] text-muted transition-colors hover:text-accent"
              >
                全部
                <ArrowRight class="size-3" />
              </RouterLink>
            </div>
            <ul class="flex flex-col gap-1">
              <li v-for="draft in recentDrafts" :key="draft.id">
                <RouterLink
                  to="/library"
                  class="flex items-center gap-2.5 rounded-lg px-2 py-2 transition-colors hover:bg-surface-2"
                >
                  <Users class="size-3.5 shrink-0 text-muted" />
                  <span class="min-w-0 flex-1">
                    <span class="block truncate text-[12.5px] text-ink">{{ draft.title }}</span>
                    <span class="block truncate text-[11px] text-muted">
                      {{ draft.genre }} · {{ draft.episodes }} 集
                    </span>
                  </span>
                  <span class="shrink-0 text-[10.5px] text-muted">{{ draft.updatedAt }}</span>
                </RouterLink>
              </li>
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  </div>
</template>
