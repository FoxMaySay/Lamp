<script setup lang="ts">
/**
 * Browse tab of the skills workspace: client-side search and category chips over the bundled
 * offline catalog, with two-column cards that open the detail drawer or install directly.
 */

import type { SkillCatalogEntryDto } from '@shared/types'
import Button from '@renderer/components/ui/Button.vue'
import Input from '@renderer/components/ui/Input.vue'
import { SKILL_CATEGORIES } from '@shared/types'
import { BookOpen, Check, Loader2, Search } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  catalog: SkillCatalogEntryDto[]
  operatingId: string | null
}>()

const emit = defineEmits<{
  open: [item: SkillCatalogEntryDto]
  install: [item: SkillCatalogEntryDto]
}>()

const { t } = useI18n()
const query = ref('')
const category = ref('all')

const categoryOptions = computed(() => [
  {
    key: 'all',
    label: t('app.skills.categories.all'),
  },
  ...SKILL_CATEGORIES.map(key => ({
    key: key as string,
    label: t(`app.skills.categories.${key}`),
  })),
])

const filtered = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  return props.catalog.filter((item) => {
    if (category.value !== 'all' && item.category !== category.value) {
      return false
    }
    if (!keyword) {
      return true
    }
    const categoryLabel = t(`app.skills.categories.${item.category}`)
    const haystack = `${item.name} ${item.description} ${item.tags.join(' ')} ${categoryLabel}`.toLowerCase()
    return haystack.includes(keyword)
  })
})

function isOperating(item: SkillCatalogEntryDto): boolean {
  return props.operatingId === `catalog:${item.catalogId}`
}
</script>

<template>
  <div class="-mx-1 -my-1 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-1 py-1">
    <div class="relative">
      <Search
        class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
        :stroke-width="1.8"
      />
      <Input
        v-model="query"
        type="search"
        class="pl-9"
        :placeholder="t('app.skills.browse.search')"
        :aria-label="t('app.skills.browse.searchAria')"
      />
    </div>

    <div class="grid grid-cols-4 gap-2">
      <button
        v-for="option in categoryOptions"
        :key="option.key"
        type="button"
        class="h-8 cursor-pointer truncate rounded-lg border px-2 text-[12px] transition-colors"
        :class="
          category === option.key
            ? 'border-accent bg-accent-soft text-accent-soft-foreground'
            : 'border-line bg-surface text-ink-soft hover:border-line-strong hover:bg-surface-2'
        "
        @click="category = option.key"
      >
        {{ option.label }}
      </button>
    </div>

    <div
      v-if="filtered.length === 0"
      class="rounded-xl bg-surface-2 px-4 py-8 text-center text-[12.5px] leading-5 text-muted"
    >
      {{ t('app.skills.browse.empty') }}
    </div>

    <div v-else class="grid gap-3 sm:grid-cols-2">
      <div
        v-for="item in filtered"
        :key="item.catalogId"
        role="button"
        tabindex="0"
        class="flex cursor-pointer flex-col gap-2.5 rounded-xl border border-line bg-surface p-3.5 transition-colors outline-none hover:border-line-strong hover:bg-surface-2/60 focus-visible:ring-2 focus-visible:ring-accent"
        @click="emit('open', item)"
        @keydown.enter.prevent="emit('open', item)"
        @keydown.space.prevent="emit('open', item)"
      >
        <div class="flex items-center gap-2.5">
          <span class="grid size-[34px] shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-soft-foreground">
            <BookOpen class="size-[18px]" :stroke-width="1.8" />
          </span>
          <div class="min-w-0 flex-1">
            <p class="truncate text-[13.5px] font-semibold text-ink">
              {{ item.name }}
            </p>
            <p class="truncate text-[11.5px] text-muted">
              {{ t(`app.skills.categories.${item.category}`) }}
            </p>
          </div>
        </div>

        <p class="line-clamp-3 min-h-[60px] text-[12px] leading-5 text-muted">
          {{ item.description }}
        </p>

        <div class="flex flex-wrap items-center gap-1.5">
          <span
            class="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px] leading-4"
            :class="
              item.installed
                ? 'border-accent/30 bg-accent-soft text-accent-soft-foreground'
                : 'border-line bg-surface-2 text-muted'
            "
          >
            <Check v-if="item.installed" class="size-2.5" :stroke-width="2.2" />
            {{ item.installed ? t('app.skills.browse.installed') : t('app.skills.browse.notInstalled') }}
          </span>
          <span
            v-for="tag in item.tags.slice(0, 2)"
            :key="tag"
            class="inline-flex items-center rounded-md border border-line bg-surface-2 px-1.5 py-0.5 text-[10.5px] leading-4 text-muted"
          >
            {{ tag }}
          </span>
        </div>

        <div class="flex items-center gap-2">
          <Button variant="outline" size="sm" class="flex-1" @click.stop="emit('open', item)">
            {{ t('app.skills.browse.viewDetail') }}
          </Button>
          <Button
            :variant="item.installed ? 'secondary' : 'primary'"
            size="sm"
            class="flex-1"
            :disabled="item.installed || Boolean(props.operatingId)"
            @click.stop="emit('install', item)"
          >
            <Loader2 v-if="isOperating(item)" class="size-3.5 animate-spin" />
            {{ item.installed ? t('app.skills.browse.installed') : t('app.skills.browse.install') }}
          </Button>
        </div>
      </div>
    </div>
  </div>
</template>
