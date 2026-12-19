<script setup lang="ts">
/**
 * Settings hub: a single category on the left-free layout, with detail panes (profile, storage
 * management) replacing the category content.
 *
 * Every control has a real effect: theme and locale write the stored preferences, profile and
 * update toggles go through IPC to the local SQLite store, and the update check only verifies the
 * bundled offline version.
 */

import type { ThemePreference } from '@renderer/composables/useAppearance'
import type { AppLocale } from '@renderer/i18n'
import AiSettingsPanel from '@renderer/components/settings/AiSettingsPanel.vue'
import ProfileSettingsPanel from '@renderer/components/settings/ProfileSettingsPanel.vue'
import SettingsListRow from '@renderer/components/settings/SettingsListRow.vue'
import SettingsSectionCard from '@renderer/components/settings/SettingsSectionCard.vue'
import SettingsSelectionDialog from '@renderer/components/settings/SettingsSelectionDialog.vue'
import StorageManagementPanel from '@renderer/components/settings/StorageManagementPanel.vue'
import Button from '@renderer/components/ui/Button.vue'
import IconButton from '@renderer/components/ui/IconButton.vue'
import Modal from '@renderer/components/ui/Modal.vue'
import Switch from '@renderer/components/ui/Switch.vue'
import { useAiConfig } from '@renderer/composables/useAiConfig'
import { useAppearance } from '@renderer/composables/useAppearance'
import { useDesktopUpdate } from '@renderer/composables/useDesktopUpdate'
import { useSettingsProfile } from '@renderer/composables/useSettingsProfile'
import { useToast } from '@renderer/composables/useToast'
import { locale, setLocale } from '@renderer/i18n'
import {
  ArrowLeft,
  BrainCircuit,
  CircleCheck,
  Download,
  HardDrive,
  Languages,
  Loader2,
  Palette,
  RefreshCw,
} from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

type SettingsDetail = 'profile' | 'storage' | 'ai'

const { t } = useI18n()
const toast = useToast()
const route = useRoute()
const { mode } = useAppearance()
const { profile, load: loadProfile } = useSettingsProfile()
const aiConfig = useAiConfig()
const update = useDesktopUpdate()

function isSettingsDetail(value: unknown): value is SettingsDetail {
  return value === 'profile' || value === 'storage' || value === 'ai'
}

const detail = ref<SettingsDetail | null>(
  isSettingsDetail(route.query.section)
    ? route.query.section
    : null,
)
const showThemeDialog = ref(false)
const showLanguageDialog = ref(false)

onMounted(() => {
  void loadProfile()
  void aiConfig.load()
  void update.load()
})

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
  {
    value: 'eyecare',
    label: t('app.topBar.themeEyecare'),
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

const themeLabel = computed(() =>
  themeOptions.value.find(option => option.value === mode.value)?.label ?? '',
)

function onSelectTheme(value: string): void {
  if (value === 'auto' || value === 'light' || value === 'dark' || value === 'eyecare') {
    mode.value = value
  }
  showThemeDialog.value = false
}

function onSelectLanguage(value: string): void {
  if (value === 'zh' || value === 'en') {
    setLocale(value)
  }
  showLanguageDialog.value = false
}

const profileNickname = computed(() =>
  profile.value?.nickname || t('app.settings.profile.placeholders.nickname'),
)

const profileSignature = computed(() =>
  profile.value?.signature || t('app.settings.profile.subtitle'),
)

const aiSummary = computed(() => {
  const current = aiConfig.config.value
  if (!current || !current.baseUrl || !current.apiKey || !current.model) {
    return t('app.settings.rows.ai.unconfigured')
  }
  return `${t(`app.settings.ai.providers.${current.provider}`)} · ${current.model}`
})

const profileMonogram = computed(() => {
  const source = profile.value?.nickname?.trim() || t('app.settings.profile.placeholders.nickname')
  return Array.from(source.slice(0, 1))[0] ?? ''
})

const autoCheckModel = computed({
  get: () => update.state.value?.autoCheck ?? true,
  set: (value: boolean) => {
    void toggleAutoCheck(value)
  },
})

async function toggleAutoCheck(enabled: boolean): Promise<void> {
  try {
    await update.setAutoCheck(enabled)
  }
  catch (cause) {
    toast.show({
      tone: 'error',
      title: t('app.settings.rows.updateAuto.failed'),
      description: cause instanceof Error
        ? cause.message
        : String(cause),
    })
  }
}

const updatePhase = computed(() => update.phase.value)

const updateDialogTitle = computed(() => {
  if (update.phase.value === 'checking') {
    return t('app.settings.update.checking.title')
  }
  if (update.phase.value === 'up-to-date') {
    return t('app.settings.update.upToDate.title')
  }
  return t('app.settings.update.error.title')
})

function closeUpdateDialog(value: boolean): void {
  if (!value && update.phase.value !== 'checking') {
    update.dismiss()
  }
}
</script>

<template>
  <div class="h-full min-h-0 overflow-y-auto">
    <div class="mx-auto flex w-full max-w-[720px] flex-col gap-6 px-6 py-6">
      <template v-if="detail">
        <div>
          <IconButton
            variant="ghost"
            size="sm"
            :label="t('app.settings.detailBack')"
            @click="detail = null"
          >
            <ArrowLeft class="size-4" :stroke-width="1.8" />
          </IconButton>
        </div>

        <ProfileSettingsPanel v-if="detail === 'profile'" />
        <StorageManagementPanel v-else-if="detail === 'storage'" />
        <AiSettingsPanel v-else-if="detail === 'ai'" />
      </template>

      <template v-else>
        <SettingsSectionCard :title="t('app.settings.sidebar.accountSystem')">
          <SettingsListRow
            :title="t('app.settings.profile.title')"
            :subtitle="profileSignature"
            :value="profileNickname"
            interactive
            show-divider
            @click="detail = 'profile'"
          >
            <template #leading>
              <span
                class="grid size-8 shrink-0 place-items-center overflow-hidden rounded-full bg-accent-soft text-[12px] font-semibold text-accent-soft-foreground"
              >
                <img
                  v-if="profile?.avatar"
                  :src="profile.avatar"
                  alt=""
                  class="size-full object-cover"
                >
                <span v-else>{{ profileMonogram }}</span>
              </span>
            </template>
          </SettingsListRow>

          <SettingsListRow
            :icon="Palette"
            :title="t('app.settings.rows.theme')"
            :value="themeLabel"
            interactive
            show-divider
            @click="showThemeDialog = true"
          />
          <SettingsListRow
            :icon="Languages"
            :title="t('app.settings.rows.language')"
            :value="locale === 'zh' ? t('app.settings.language.nameZh') : t('app.settings.language.nameEn')"
            interactive
            show-divider
            @click="showLanguageDialog = true"
          />
          <SettingsListRow
            :icon="BrainCircuit"
            :title="t('app.settings.rows.ai.title')"
            :subtitle="t('app.settings.rows.ai.subtitle')"
            :value="aiSummary"
            interactive
            show-divider
            @click="detail = 'ai'"
          />
          <SettingsListRow
            :icon="HardDrive"
            :title="t('app.settings.rows.storage.title')"
            :subtitle="t('app.settings.rows.storage.subtitle')"
            interactive
            show-divider
            @click="detail = 'storage'"
          />
          <SettingsListRow
            :title="t('app.settings.rows.updateAuto.title')"
            :subtitle="t('app.settings.rows.updateAuto.subtitle')"
            show-divider
          >
            <template #leading>
              <span class="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-2 text-muted">
                <Download class="size-[18px]" :stroke-width="1.8" />
              </span>
            </template>
            <template #trailing>
              <Switch
                v-model="autoCheckModel"
                :aria-label="t('app.settings.rows.updateAuto.title')"
              />
            </template>
          </SettingsListRow>
          <SettingsListRow
            :icon="RefreshCw"
            :title="t('app.settings.rows.updateCheck.title')"
            :subtitle="t('app.settings.rows.updateCheck.subtitle')"
            interactive
            @click="update.check()"
          />
        </SettingsSectionCard>
      </template>
    </div>

    <SettingsSelectionDialog
      :open="showThemeDialog"
      :title="t('app.settings.rows.theme')"
      :description="t('app.settings.appearance.description')"
      :options="themeOptions"
      :model-value="mode"
      @update:open="showThemeDialog = $event"
      @select="onSelectTheme"
    />

    <SettingsSelectionDialog
      :open="showLanguageDialog"
      :title="t('app.settings.rows.language')"
      :description="t('app.settings.language.description')"
      :options="localeOptions"
      :model-value="locale"
      @update:open="showLanguageDialog = $event"
      @select="onSelectLanguage"
    />

    <Modal
      :open="updatePhase !== 'idle'"
      :title="updateDialogTitle"
      size="sm"
      :dismissible="updatePhase !== 'checking'"
      :close="updatePhase !== 'checking'"
      @update:open="closeUpdateDialog"
    >
      <div v-if="updatePhase === 'checking'" class="flex items-center gap-2.5 py-1 text-[13px] text-ink-soft">
        <Loader2 class="size-4 animate-spin text-accent-soft-foreground" />
        {{ t('app.settings.update.checking.body') }}
      </div>
      <div v-else-if="updatePhase === 'up-to-date'" class="flex items-start gap-2.5 py-1">
        <CircleCheck class="mt-0.5 size-4 shrink-0 text-success" :stroke-width="1.8" />
        <p class="text-[13px] leading-6 text-ink-soft">
          {{ t('app.settings.update.upToDate.body', { version: update.result.value?.currentVersion ?? update.state.value?.currentVersion ?? '—' }) }}
        </p>
      </div>
      <p v-else class="py-1 text-[13px] leading-6 text-danger">
        {{ update.checkError.value || t('app.settings.update.error.body') }}
      </p>

      <template v-if="updatePhase !== 'checking'" #footer="{ close }">
        <Button variant="ghost" size="sm" @click="close">
          {{ t('app.common.close') }}
        </Button>
        <Button
          v-if="updatePhase === 'error'"
          variant="primary"
          size="sm"
          @click="update.check()"
        >
          {{ t('app.settings.update.retry') }}
        </Button>
        <Button v-else variant="primary" size="sm" @click="close">
          {{ t('app.settings.update.ok') }}
        </Button>
      </template>
    </Modal>
  </div>
</template>
