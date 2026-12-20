<script setup lang="ts">
/**
 * Writing page: renders the block editor for the active scene and wires scene switching, creation
 * and roster refresh through the writing-scene composable.
 *
 * The page keeps no body or roster state itself; the editor ref is exposed only so the composable
 * can flush pending edits before switching scenes or prefetching the previous scene heading.
 */

import ScriptEditor from '@renderer/components/editor/ScriptEditor.vue'
import Button from '@renderer/components/ui/Button.vue'
import { useScriptAiPanel } from '@renderer/composables/useScriptAiPanel'
import { useScriptSettingsPanel } from '@renderer/composables/useScriptSettingsPanel'
import { useScriptWriteScene } from '@renderer/composables/useScriptWriteScene'
import { PanelRightClose, PanelRightOpen, Settings2 } from 'lucide-vue-next'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { onBeforeRouteLeave } from 'vue-router'

const { t } = useI18n()
const settingsOpen = useScriptSettingsPanel()
const aiPanelOpen = useScriptAiPanel()
const editorRef = ref<{ flush: () => Promise<void> } | null>(null)

const {
  scriptId,
  activeScene,
  activeSceneNumber,
  previousSceneHeading,
  sceneBody,
  roster,
  characters,
  locations,
  handleCreated,
  handleSaved,
  handleCharactersChanged,
} = useScriptWriteScene({
  flush: () => editorRef.value?.flush(),
})

// Pending debounced body writes create character cards, so finish them before another page reads them.
onBeforeRouteLeave(async () => {
  await editorRef.value?.flush()
})
</script>

<template>
  <div class="flex min-h-full flex-col">
    <ScriptEditor
      ref="editorRef"
      :script-id="scriptId"
      :scene="activeScene"
      :scene-number="activeSceneNumber"
      :previous-scene-heading="previousSceneHeading"
      :body="sceneBody"
      :roster="roster"
      :characters="characters"
      :locations="locations"
      class="flex-1"
      @saved="handleSaved"
      @created="handleCreated"
      @characters-changed="handleCharactersChanged"
    >
      <template #toolbar-actions>
        <div class="flex shrink-0 items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            class="w-8 shrink-0 px-0"
            :aria-label="t('script.shell.write.settingsAriaLabel')"
            :title="t('script.shell.write.settings')"
            @click="settingsOpen = true"
          >
            <Settings2 class="size-3.5" :stroke-width="1.8" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            class="w-8 shrink-0 px-0"
            :aria-label="aiPanelOpen ? t('script.shell.write.aiPanelHide') : t('script.shell.write.aiPanelShow')"
            :title="aiPanelOpen ? t('script.shell.write.aiPanelHide') : t('script.shell.write.aiPanelShow')"
            @click="aiPanelOpen = !aiPanelOpen"
          >
            <PanelRightClose v-if="aiPanelOpen" class="size-3.5" :stroke-width="1.8" aria-hidden="true" />
            <PanelRightOpen v-else class="size-3.5" :stroke-width="1.8" aria-hidden="true" />
          </Button>
        </div>
      </template>
    </ScriptEditor>
  </div>
</template>
