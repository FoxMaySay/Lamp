<script setup lang="ts">
/**
 * AI endpoint settings pane: provider protocol, request URL, API key and model.
 *
 * Values are stored in the local SQLite preferences and used only by the main-process chat client;
 * switching provider pre-fills that provider's public endpoint when the URL is still empty or a
 * known default. Saving runs a main-process verification request and reports the rejected field.
 */

import type { AiProvider } from '@shared/types'
import Button from '@renderer/components/ui/Button.vue'
import Field from '@renderer/components/ui/Field.vue'
import Input from '@renderer/components/ui/Input.vue'
import Select from '@renderer/components/ui/Select.vue'
import { useAiConfig } from '@renderer/composables/useAiConfig'
import { useToast } from '@renderer/composables/useToast'
import { ApiError } from '@renderer/lib/api'
import { AI_CONFIG_LIMITS, AI_PROVIDERS, isAiProvider } from '@shared/types'
import { Loader2, Save } from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SettingsSectionCard from './SettingsSectionCard.vue'

const PROVIDER_DEFAULT_URLS: Record<AiProvider, string> = {
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com',
}

const { t } = useI18n()
const toast = useToast()
const { config, loading, loadFailed, saving, load, save } = useAiConfig()

const provider = ref<AiProvider>('openai')
const baseUrl = ref('')
const apiKey = ref('')
const model = ref('')

onMounted(async () => {
  await load()
  const current = config.value
  if (!current)
    return
  provider.value = current.provider
  baseUrl.value = current.baseUrl
  apiKey.value = current.apiKey
  model.value = current.model
})

const providerOptions = computed(() => AI_PROVIDERS.map(value => ({
  value,
  label: t(`app.settings.ai.providers.${value}`),
})))

const providerModel = computed({
  get: () => provider.value as string,
  set: (value: string | undefined) => {
    if (isAiProvider(value))
      provider.value = value
  },
})

watch(provider, (next, previous) => {
  const knownDefaults = new Set(Object.values(PROVIDER_DEFAULT_URLS))
  if (!baseUrl.value.trim() || (previous && baseUrl.value.trim() === PROVIDER_DEFAULT_URLS[previous] && knownDefaults.has(baseUrl.value.trim())))
    baseUrl.value = PROVIDER_DEFAULT_URLS[next]
})

const baseUrlPlaceholder = computed(() => PROVIDER_DEFAULT_URLS[provider.value])
const modelPlaceholder = computed(() => t(`app.settings.ai.modelPlaceholders.${provider.value}`))
const pathHint = computed(() => t(`app.settings.ai.pathHints.${provider.value}`))

const canSave = computed(() =>
  baseUrl.value.trim() !== ''
  && apiKey.value.trim() !== ''
  && model.value.trim() !== '',
)

const canClear = computed(() =>
  baseUrl.value.trim() !== ''
  || apiKey.value.trim() !== ''
  || model.value.trim() !== '',
)

function saveFailure(cause: unknown): { title: string, description: string } {
  if (!(cause instanceof ApiError)) {
    return {
      title: t('app.settings.ai.saveFailed'),
      description: t('app.settings.ai.saveFailedHint'),
    }
  }
  const fail = (description: string) => ({
    title: t('app.settings.ai.verifyFailed'),
    description,
  })
  const { name, details } = cause.data
  if (name === 'AI_RATE_LIMITED')
    return fail(t('app.settings.ai.verify.rateLimited'))
  if (name === 'AI_UPSTREAM_ERROR')
    return fail(t('app.settings.ai.verify.upstream'))
  if (name === 'INVALID_AI_CONFIG') {
    const field = details?.field
    const reason = details?.reason
    if (field === 'baseUrl') {
      return fail(t(reason === 'timeout'
        ? 'app.settings.ai.verify.timeout'
        : 'app.settings.ai.verify.baseUrl'))
    }
    if (field === 'apiKey')
      return fail(t('app.settings.ai.verify.apiKey'))
    if (field === 'model')
      return fail(t('app.settings.ai.verify.model'))
  }
  return {
    title: t('app.settings.ai.saveFailed'),
    description: t('app.settings.ai.saveFailedHint'),
  }
}

async function submit(): Promise<void> {
  if (!canSave.value || saving.value)
    return
  try {
    await save({
      provider: provider.value,
      baseUrl: baseUrl.value.trim(),
      apiKey: apiKey.value.trim(),
      model: model.value.trim(),
    })
    toast.show({
      tone: 'success',
      title: t('app.settings.ai.saved'),
    })
  }
  catch (cause) {
    const failure = saveFailure(cause)
    toast.show({
      tone: 'error',
      title: failure.title,
      description: failure.description,
    })
  }
}

async function clear(): Promise<void> {
  if (!canClear.value || saving.value)
    return
  try {
    await save({
      provider: provider.value,
      baseUrl: '',
      apiKey: '',
      model: '',
    })
    baseUrl.value = ''
    apiKey.value = ''
    model.value = ''
    toast.show({
      tone: 'success',
      title: t('app.settings.ai.cleared'),
    })
  }
  catch {
    toast.show({
      tone: 'error',
      title: t('app.settings.ai.saveFailed'),
      description: t('app.settings.ai.saveFailedHint'),
    })
  }
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <SettingsSectionCard :title="t('app.settings.ai.title')">
      <form class="flex flex-col gap-4 p-4" @submit.prevent="submit">
        <p class="text-[12.5px] leading-5 text-muted">
          {{ t('app.settings.ai.description') }}
        </p>
        <p v-if="loadFailed" class="text-[12.5px] leading-5 text-danger" role="alert">
          {{ t('app.settings.ai.loadFailed') }}
        </p>

        <Field :label="t('app.settings.ai.fields.provider')" :hint="t('app.settings.ai.providerHint')">
          <Select
            v-model="providerModel"
            :options="providerOptions"
            :placeholder="t('app.settings.ai.fields.provider')"
            :aria-label="t('app.settings.ai.fields.provider')"
          />
        </Field>

        <Field :label="t('app.settings.ai.fields.baseUrl')" :hint="pathHint">
          <Input
            v-model="baseUrl"
            type="url"
            :maxlength="AI_CONFIG_LIMITS.baseUrlMaxLength"
            :placeholder="baseUrlPlaceholder"
            :disabled="loading"
          />
        </Field>

        <Field :label="t('app.settings.ai.fields.apiKey')" :hint="t('app.settings.ai.apiKeyHint')">
          <Input
            v-model="apiKey"
            type="password"
            autocomplete="off"
            :maxlength="AI_CONFIG_LIMITS.apiKeyMaxLength"
            :placeholder="t('app.settings.ai.apiKeyPlaceholder')"
            :disabled="loading"
          />
        </Field>

        <Field :label="t('app.settings.ai.fields.model')" :hint="t('app.settings.ai.modelHint')">
          <Input
            v-model="model"
            :maxlength="AI_CONFIG_LIMITS.modelMaxLength"
            :placeholder="modelPlaceholder"
            :disabled="loading"
          />
        </Field>

        <div class="flex items-center justify-end gap-2 pt-1">
          <Button v-if="canClear" variant="ghost" size="sm" :disabled="saving || loading" @click="clear">
            {{ t('app.settings.ai.clear') }}
          </Button>
          <Button type="submit" variant="primary" size="sm" :disabled="!canSave || saving || loading">
            <Loader2 v-if="saving" class="size-3.5 animate-spin" :stroke-width="1.8" />
            <Save v-else class="size-3.5" :stroke-width="1.8" />
            {{ t('app.settings.ai.save') }}
          </Button>
        </div>
      </form>
    </SettingsSectionCard>
  </div>
</template>
