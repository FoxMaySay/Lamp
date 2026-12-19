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
import { useScriptSettingsPanel } from '@renderer/composables/useScriptSettingsPanel'
import { useScriptWriteScene } from '@renderer/composables/useScriptWriteScene'
import { Settings2 } from 'lucide-vue-next'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { onBeforeRouteLeave } from 'vue-router'

const { t } = useI18n()
const settingsOpen = useScriptSettingsPanel()
const editorRef = ref<{ flush: () => Promise<void> } | null>(null)

const {
  scriptId,
  activeScene,
  activeSceneNumber,
  previousSceneHeading,
  sceneBody,
  roster,
  characters,
  handleCreated,
  handleSaved,
  createScene,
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
      class="flex-1"
      @saved="handleSaved"
      @created="handleCreated"
      @request-scene="createScene"
      @characters-changed="handleCharactersChanged"
    >
      <template #toolbar-actions>
        <Button
          variant="ghost"
          size="sm"
          class="shrink-0 gap-1.5 px-2.5"
          :aria-label="t('script.shell.write.settingsAriaLabel')"
          @click="settingsOpen = true"
        >
          <Settings2 class="size-3.5" :stroke-width="1.8" />
          <span class="hidden sm:inline">{{ t('script.shell.write.settings') }}</span>
        </Button>
      </template>
    </ScriptEditor>
  </div>
</template>
