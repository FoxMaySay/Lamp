<script setup lang="ts">
/**
 * Settings: appearance, interface language, runtime facts and the user data folder.
 *
 * Every control has a real effect (theme class, stored locale, clipboard, shell open); there are no
 * decorative toggles.
 */

import type { ThemePreference } from '@renderer/composables/useAppearance'
import type { AppLocale } from '@renderer/i18n'
import Badge from '@renderer/components/ui/Badge.vue'
import Button from '@renderer/components/ui/Button.vue'
import Card from '@renderer/components/ui/Card.vue'
import SegmentedControl from '@renderer/components/ui/SegmentedControl.vue'
import { useAppearance } from '@renderer/composables/useAppearance'
import { useRuntimeInfo } from '@renderer/composables/useRuntimeInfo'
import { useToast } from '@renderer/composables/useToast'
import { locale, setLocale } from '@renderer/i18n'
import { call } from '@renderer/lib/api'
import { Copy, FolderOpen } from 'lucide-vue-next'
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const toast = useToast()
const { mode } = useAppearance()
const { info, loading, error, load } = useRuntimeInfo()

const themeOptions = computed<{ value: ThemePreference, label: string }[]>(() => [
  {
    value: 'auto',
    label: t('app.topBar.themeAuto'),
  },
  {
    value: 'light',
    label: t('app.topBar.themeLight'),
  },
  {
    value: 'dark',
    label: t('app.topBar.themeDark'),
  },
])

const localeOptions = computed<{ value: AppLocale, label: string }[]>(() => [
  {
    value: 'zh',
    label: t('app.settings.language.nameZh'),
  },
  {
    value: 'en',
    label: t('app.settings.language.nameEn'),
  },
])

const localeModel = computed({
  get: () => locale.value,
  set: (value: string) => {
    setLocale(value as AppLocale)
  },
})

const runtimeRows = computed(() => [
  {
    label: t('app.settings.runtime.electron'),
    value: info.value?.electron ?? '—',
  },
  {
    label: t('app.settings.runtime.chromium'),
    value: info.value?.chrome ?? '—',
  },
  {
    label: t('app.settings.runtime.node'),
    value: info.value?.node ?? '—',
  },
  {
    label: t('app.settings.runtime.v8'),
    value: info.value?.v8 ?? '—',
  },
  {
    label: t('app.settings.runtime.platform'),
    value: info.value?.platform ?? '—',
  },
])

const runtimeStatus = computed(() => {
  if (info.value) {
    return t('app.settings.runtime.status.connected')
  }
  if (loading.value) {
    return t('app.settings.runtime.status.loading')
  }
  if (error.value) {
    return t('app.settings.runtime.status.failed')
  }
  return t('app.settings.runtime.status.idle')
})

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
    toast.show({
      tone: 'success',
      title: t('app.settings.userData.copied', { label }),
    })
  }
  catch {
    toast.show({
      tone: 'error',
      title: t('app.settings.userData.copyFailed'),
      description: t('app.settings.userData.copyFailedDescription'),
    })
  }
}

async function openUserData(): Promise<void> {
  try {
    await call(window.api.openUserData())
  }
  catch (cause) {
    toast.show({
      tone: 'error',
      title: t('app.settings.userData.openFailed'),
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
          {{ t('app.settings.kicker') }}
        </p>
        <h1 class="mt-2 font-display text-[34px] leading-tight text-ink">
          {{ t('app.settings.title') }}
        </h1>
        <p class="mt-1.5 text-[13px] text-muted">
          {{ t('app.settings.description') }}
        </p>
      </section>

      <Card class="flex flex-col gap-4">
        <div class="flex items-start justify-between gap-4">
          <div>
            <h2 class="text-[13px] font-semibold text-ink">
              {{ t('app.settings.appearance.title') }}
            </h2>
            <p class="mt-1 text-[12px] leading-5 text-muted">
              {{ t('app.settings.appearance.description') }}
            </p>
          </div>
          <Badge variant="outline">
            {{ t('app.settings.appearance.local') }}
          </Badge>
        </div>
        <SegmentedControl
          v-model="mode"
          :options="themeOptions"
          :aria-label="t('app.settings.appearance.ariaLabel')"
        />
      </Card>

      <Card class="flex flex-col gap-4">
        <div>
          <h2 class="text-[13px] font-semibold text-ink">
            {{ t('app.settings.language.title') }}
          </h2>
          <p class="mt-1 text-[12px] leading-5 text-muted">
            {{ t('app.settings.language.description') }}
          </p>
        </div>
        <SegmentedControl
          v-model="localeModel"
          :options="localeOptions"
          :aria-label="t('app.settings.language.ariaLabel')"
        />
      </Card>

      <Card class="flex flex-col gap-4">
        <div class="flex items-start justify-between gap-4">
          <div>
            <h2 class="text-[13px] font-semibold text-ink">
              {{ t('app.settings.runtime.title') }}
            </h2>
            <p class="mt-1 text-[12px] leading-5 text-muted">
              {{ t('app.settings.runtime.description') }}
            </p>
          </div>
          <Badge variant="accent">
            {{ runtimeStatus }}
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
            {{ t('app.settings.userData.title') }}
          </p>
          <p class="font-mono text-[11.5px] break-all text-ink-soft">
            {{ info?.userData ?? t('app.common.loading') }}
          </p>
          <div class="flex flex-wrap items-center gap-2 pt-1">
            <Button
              variant="secondary"
              size="sm"
              @click="copy(versionSummary, t('app.settings.userData.versionLabel'))"
            >
              <Copy class="size-3.5" />
              {{ t('app.settings.userData.copyVersion') }}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              :disabled="!info"
              @click="info && copy(info.userData, t('app.settings.userData.pathLabel'))"
            >
              <Copy class="size-3.5" />
              {{ t('app.settings.userData.copyPath') }}
            </Button>
            <Button variant="outline" size="sm" @click="openUserData">
              <FolderOpen class="size-3.5" />
              {{ t('app.settings.userData.open') }}
            </Button>
          </div>
        </div>
      </Card>

      <div class="flex items-start gap-2 rounded-lg bg-surface-2 px-4 py-3">
        <p class="text-[11.5px] leading-5 text-muted">
          {{ t('app.settings.about') }}
        </p>
      </div>
    </div>
  </div>
</template>
