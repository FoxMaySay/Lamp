<script setup lang="ts">
/**
 * Appearances sub-page: scene-ordered list of cast hits for one character, loaded from the main
 * process rule and linking each row to the writing page for that scene.
 */

import type { ScriptCharacterAppearanceDto } from '@shared/types'
import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import Card from '@renderer/components/ui/Card.vue'
import EmptyState from '@renderer/components/ui/EmptyState.vue'
import { call } from '@renderer/lib/api'
import { Clapperboard, MapPin, MessageSquareQuote } from 'lucide-vue-next'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

const props = defineProps<{
  scriptId: string
  characterId: string
}>()

const { t } = useI18n()
const router = useRouter()

const appearances = ref<ScriptCharacterAppearanceDto[]>([])
const loading = ref(false)
const failed = ref(false)
let request = 0

async function load(): Promise<void> {
  const current = ++request
  loading.value = true
  failed.value = false
  try {
    const list = await call(window.api.characters.appearances(props.scriptId, props.characterId))
    if (current === request) {
      appearances.value = list
    }
  }
  catch {
    if (current === request) {
      failed.value = true
    }
  }
  finally {
    if (current === request) {
      loading.value = false
    }
  }
}

watch(() => [props.scriptId, props.characterId], load, { immediate: true })

function openInWrite(sceneId: string): void {
  void router.push({
    name: 'workbench-write',
    params: { scriptId: props.scriptId },
    query: { scene: sceneId },
  })
}
</script>

<template>
  <section class="flex flex-col gap-4">
    <div>
      <h2 class="text-[14px] font-semibold text-ink">
        {{ t('script.shell.characters.appearances.title') }}
      </h2>
      <p class="mt-1 text-[12px] leading-5 text-muted">
        {{ t('script.shell.characters.appearances.description') }}
      </p>
    </div>

    <div v-if="loading" class="py-8 text-center text-[13px] text-muted">
      {{ t('app.common.loading') }}
    </div>

    <Alert v-else-if="failed" tone="error" :message="t('script.shell.characters.appearances.loadError')">
      <Button variant="outline" size="sm" class="mt-3" @click="load">
        {{ t('script.shell.common.retry') }}
      </Button>
    </Alert>

    <EmptyState
      v-else-if="appearances.length === 0"
      :title="t('script.shell.characters.appearances.emptyTitle')"
      :description="t('script.shell.characters.appearances.emptyDescription')"
    >
      <template #icon>
        <Clapperboard class="size-4" :stroke-width="1.8" />
      </template>
    </EmptyState>

    <Card v-else :padded="false" class="overflow-hidden">
      <ul class="divide-y divide-line">
        <li v-for="appearance in appearances" :key="appearance.sceneId" class="flex items-center gap-3 px-4 py-3">
          <span class="w-16 shrink-0 font-mono text-[11px] text-muted">
            {{ t('script.shell.characters.appearances.sceneNumber', { number: appearance.sceneNumber }) }}
          </span>
          <div class="min-w-0 flex-1">
            <p class="truncate text-[13.5px] font-medium text-ink">
              {{ appearance.title }}
            </p>
            <p class="mt-0.5 flex items-center gap-1.5 truncate text-[11.5px] text-muted">
              <MapPin class="size-3 shrink-0" :stroke-width="1.8" />
              <span class="truncate">
                {{ appearance.location.trim() || t('script.shell.characters.appearances.noLocation') }}
              </span>
              <span>·</span>
              <MessageSquareQuote class="size-3 shrink-0" :stroke-width="1.8" />
              <span class="shrink-0">
                {{ t('script.shell.characters.appearances.dialogueCount', { count: appearance.dialogueCount }) }}
              </span>
            </p>
          </div>
          <Button variant="outline" size="sm" @click="openInWrite(appearance.sceneId)">
            {{ t('script.shell.characters.appearances.openInWrite') }}
          </Button>
        </li>
      </ul>
    </Card>
  </section>
</template>
