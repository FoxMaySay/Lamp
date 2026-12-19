<script setup lang="ts">
/**
 * Immersive screenplay workbench shell: left sidebar, draggable divider, routed child page and the
 * right-rail AI panel on the writing route.
 *
 * The detail query is provided once here and injected by the sidebar and every page. The AI bridge
 * is provided at this level so the editor and the right rail share scene context without a global store.
 */

import AiPanel from '@renderer/components/ai/AiPanel.vue'
import Alert from '@renderer/components/ui/Alert.vue'
import Button from '@renderer/components/ui/Button.vue'
import PanelResizer from '@renderer/components/workbench/PanelResizer.vue'
import ScriptExportDialog from '@renderer/components/workbench/ScriptExportDialog.vue'
import ScriptSettingsDialog from '@renderer/components/workbench/ScriptSettingsDialog.vue'
import WorkbenchSidebar from '@renderer/components/workbench/WorkbenchSidebar.vue'
import { provideScriptAiBridge } from '@renderer/composables/useScriptAiBridge'
import { useScriptAiPanel } from '@renderer/composables/useScriptAiPanel'
import { provideScriptDetail } from '@renderer/composables/useScriptDetail'
import { useScriptExportPanel } from '@renderer/composables/useScriptExportPanel'
import { PANEL_WIDTH_LIMITS, useScriptPanelWidths } from '@renderer/composables/useScriptPanelWidths'
import { useScriptSettingsPanel } from '@renderer/composables/useScriptSettingsPanel'
import { ArrowLeft } from 'lucide-vue-next'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterView, useRoute, useRouter } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

function routeScriptId(): string {
  const value = route.params.scriptId
  if (typeof value === 'string') {
    return value
  }
  return Array.isArray(value)
    ? value[0] ?? ''
    : ''
}

const scriptId = ref(routeScriptId())
watch(() => route.params.scriptId, () => {
  scriptId.value = routeScriptId()
})

const { detail, loading, error } = provideScriptDetail(scriptId)
const { leftWidth, rightWidth } = useScriptPanelWidths()
const settingsOpen = useScriptSettingsPanel()
const aiPanelOpen = useScriptAiPanel()
const exportOpen = useScriptExportPanel()
const aiBridge = provideScriptAiBridge()
const isWritePage = computed(() => route.name === 'workbench-write')

onBeforeUnmount(() => {
  settingsOpen.value = false
  exportOpen.value = false
})

const leftStyle = computed(() => `--panel-left: ${leftWidth.value}px`)
const rightStyle = computed(() => `--panel-right: ${rightWidth.value}px`)

function backToWorkspace(): void {
  void router.push('/workspace')
}
</script>

<template>
  <div class="flex h-full min-h-0" :style="leftStyle">
    <aside
      v-if="detail"
      class="flex w-[var(--panel-left)] shrink-0 flex-col overflow-y-auto border-r border-line bg-surface px-3 py-4"
    >
      <WorkbenchSidebar />
    </aside>

    <PanelResizer
      v-if="detail"
      v-model="leftWidth"
      :min="PANEL_WIDTH_LIMITS.left.min"
      :max="PANEL_WIDTH_LIMITS.left.max"
      :fallback="PANEL_WIDTH_LIMITS.left.fallback"
      :label="t('script.editor.panelResizer.leftAriaLabel')"
    />

    <div class="min-w-0 flex-1 overflow-y-auto">
      <div
        v-if="loading && !detail"
        class="grid h-full place-items-center p-8 text-[13px] text-muted"
      >
        {{ t('script.shell.common.loadingScript') }}
      </div>

      <div v-else-if="error" class="mx-auto max-w-xl px-8 py-10">
        <Alert
          tone="error"
          :title="t('script.shell.workspace.loadErrorTitle')"
          :message="t('script.shell.workspace.loadErrorMessage')"
        >
          <Button variant="outline" size="sm" class="mt-3" @click="backToWorkspace">
            <ArrowLeft class="size-3.5" :stroke-width="1.8" />
            {{ t('script.shell.common.backToWorkspace') }}
          </Button>
        </Alert>
      </div>

      <RouterView v-else-if="detail" />
    </div>

    <template v-if="isWritePage && detail">
      <PanelResizer
        v-show="aiPanelOpen"
        v-model="rightWidth"
        side="right"
        :min="PANEL_WIDTH_LIMITS.right.min"
        :max="PANEL_WIDTH_LIMITS.right.max"
        :fallback="PANEL_WIDTH_LIMITS.right.fallback"
        :label="t('script.editor.panelResizer.rightAriaLabel')"
      />

      <aside
        v-show="aiPanelOpen"
        class="flex w-[var(--panel-right)] shrink-0 flex-col overflow-hidden border-l border-line bg-surface"
        :style="rightStyle"
      >
        <AiPanel :key="detail.id" :script-id="detail.id" :bridge="aiBridge" class="min-h-0 flex-1" />
      </aside>
    </template>

    <ScriptSettingsDialog v-if="detail" />
    <ScriptExportDialog v-if="detail" />
  </div>
</template>
