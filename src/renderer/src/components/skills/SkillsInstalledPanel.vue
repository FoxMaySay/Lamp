<script setup lang="ts">
/**
 * Left column of the skills library: installed skills with a status filter, enable switches and
 * selection into the detail drawer.
 */

import type { SkillDto } from '@shared/types'
import type { InstalledFilter } from './types'
import Select from '@renderer/components/ui/Select.vue'
import Switch from '@renderer/components/ui/Switch.vue'
import { Loader2, Package, Sparkles } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  installed: SkillDto[]
  selectedId: string | null
  operatingId: string | null
  loading: boolean
}>()

const emit = defineEmits<{
  select: [skill: SkillDto]
  toggle: [skill: SkillDto, enabled: boolean]
}>()

const { t } = useI18n()
const filter = ref<InstalledFilter>('all')

const filterOptions = computed(() => [
  {
    value: 'all',
    label: t('app.skills.installed.filter.all'),
  },
  {
    value: 'enabled',
    label: t('app.skills.installed.filter.enabled'),
  },
  {
    value: 'disabled',
    label: t('app.skills.installed.filter.disabled'),
  },
])

const filterModel = computed({
  get: () => filter.value as string,
  set: (value: string | undefined) => {
    if (value === 'all' || value === 'enabled' || value === 'disabled') {
      filter.value = value
    }
  },
})

const filtered = computed(() => {
  if (filter.value === 'enabled') {
    return props.installed.filter(skill => skill.enabled)
  }
  if (filter.value === 'disabled') {
    return props.installed.filter(skill => !skill.enabled)
  }
  return props.installed
})

const emptyMessage = computed(() => {
  if (props.installed.length === 0) {
    return t('app.skills.installed.emptyAll')
  }
  return filter.value === 'enabled'
    ? t('app.skills.installed.emptyEnabled')
    : t('app.skills.installed.emptyDisabled')
})
</script>

<template>
  <div class="flex h-full min-h-0 flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-soft">
    <div class="flex items-center gap-2.5">
      <span class="grid size-[34px] shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-soft-foreground">
        <Package class="size-[18px]" :stroke-width="1.8" />
      </span>
      <div class="min-w-0 flex-1">
        <h2 class="truncate text-[14px] font-semibold text-ink">
          {{ t('app.skills.installed.title') }}
        </h2>
        <p class="truncate text-[12px] text-muted">
          {{ t('app.skills.installed.count', { count: props.installed.length }) }}
        </p>
      </div>
      <div class="w-24 shrink-0">
        <Select
          v-model="filterModel"
          :options="filterOptions"
          :aria-label="t('app.skills.installed.filterLabel')"
        />
      </div>
    </div>

    <div v-if="props.loading && props.installed.length === 0" class="flex items-center justify-center gap-2 py-10 text-[12.5px] text-muted">
      <Loader2 class="size-4 animate-spin" />
      {{ t('app.skills.loading') }}
    </div>

    <div v-else-if="filtered.length === 0" class="rounded-xl bg-surface-2 px-4 py-6 text-center text-[12.5px] leading-5 text-muted">
      {{ emptyMessage }}
    </div>

    <div v-else class="-mx-1 -my-1 flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-1 py-1">
      <div
        v-for="skill in filtered"
        :key="skill.id"
        role="button"
        tabindex="0"
        class="cursor-pointer rounded-xl border p-3 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent"
        :class="
          props.selectedId === skill.id
            ? 'border-accent/60 bg-accent-soft'
            : 'border-line bg-surface hover:border-line-strong hover:bg-surface-2'
        "
        @click="emit('select', skill)"
        @keydown.enter.prevent="emit('select', skill)"
        @keydown.space.prevent="emit('select', skill)"
      >
        <div class="flex items-center gap-2.5">
          <span class="grid size-[34px] shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-soft-foreground">
            <Sparkles class="size-[18px]" :stroke-width="1.8" />
          </span>
          <div class="min-w-0 flex-1">
            <p class="truncate text-[13.5px] font-semibold text-ink">
              {{ skill.name }}
            </p>
            <p class="mt-0.5 line-clamp-2 text-[12px] leading-5 text-muted">
              {{ skill.description || t('app.skills.installed.noDescription') }}
            </p>
            <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span
                class="inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10.5px] leading-4"
                :class="
                  skill.enabled
                    ? 'border-accent/30 bg-accent-soft text-accent-soft-foreground'
                    : 'border-line bg-surface-2 text-muted'
                "
              >
                {{ skill.enabled ? t('app.skills.installed.enabled') : t('app.skills.installed.disabled') }}
              </span>
              <span
                v-if="skill.isCore"
                class="inline-flex items-center rounded-md border border-line bg-surface-2 px-1.5 py-0.5 text-[10.5px] leading-4 text-muted"
              >
                {{ t('app.skills.installed.core') }}
              </span>
              <span class="inline-flex items-center rounded-md border border-line bg-surface-2 px-1.5 py-0.5 text-[10.5px] leading-4 text-muted">
                {{ t(`app.skills.categories.${skill.category}`) }}
              </span>
            </div>
          </div>
          <span @click.stop>
            <Switch
              :model-value="skill.enabled"
              :disabled="skill.isCore || Boolean(props.operatingId)"
              :aria-label="t('app.skills.installed.toggleAria', { name: skill.name })"
              @update:model-value="(value) => emit('toggle', skill, value)"
            />
          </span>
        </div>
      </div>
    </div>
  </div>
</template>
