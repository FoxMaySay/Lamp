<script setup lang="ts">
/**
 * Edits the daily task reminder switch and local notification time.
 */

import Button from '@renderer/components/ui/Button.vue'
import Switch from '@renderer/components/ui/Switch.vue'
import { useTaskReminders } from '@renderer/composables/useTaskReminders'
import { Bell, Check, ChevronDown, Clock } from 'lucide-vue-next'
import {
  ListboxContent,
  ListboxItem,
  ListboxRoot,
  PopoverClose,
  PopoverContent,
  PopoverPortal,
  PopoverRoot,
  PopoverTrigger,
} from 'reka-ui'
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import SettingsListRow from './SettingsListRow.vue'
import SettingsSectionCard from './SettingsSectionCard.vue'

const { t } = useI18n()
const { settings, saving, load, update } = useTaskReminders()
const pickerOpen = ref(false)
const draft = reactive({ hour: '00', minute: '00' })
const timeFields = ([
  { field: 'hour', length: 24 },
  { field: 'minute', length: 60 },
] as const).map(({ field, length }) => ({
  field,
  values: Array.from({ length }, (_, index) => String(index).padStart(2, '0')),
}))
const draftTime = computed(() => `${draft.hour}:${draft.minute}`)
const disabled = computed(() => !settings.value || saving.value)
const canSaveTime = computed(() => !disabled.value && draftTime.value !== settings.value?.time)

onMounted(() => {
  void load()
})

function setPickerOpen(open: boolean): void {
  if (open && settings.value) {
    const { time } = settings.value
    draft.hour = time.slice(0, 2)
    draft.minute = time.slice(3, 5)
  }
  pickerOpen.value = open
}

function centerSelectedOptions(event: Event): void {
  if (!(event.currentTarget instanceof HTMLElement)) {
    return
  }
  for (const list of event.currentTarget.querySelectorAll<HTMLElement>('[role="listbox"]')) {
    const selected = list.querySelector<HTMLElement>('[aria-selected="true"]')
    if (selected) {
      list.scrollTop = selected.offsetTop - (list.clientHeight - selected.offsetHeight) / 2
    }
  }
}

async function saveTime(): Promise<void> {
  if (!canSaveTime.value) {
    return
  }
  const time = draftTime.value
  await update({ time })
  if (settings.value?.time === time) {
    pickerOpen.value = false
  }
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <SettingsSectionCard :title="t('app.settings.reminders.title')">
      <SettingsListRow
        :icon="Bell"
        :title="t('app.settings.reminders.unfinished')"
        show-divider
      >
        <template #trailing>
          <Switch
            :model-value="settings?.enabled ?? false"
            :disabled="disabled"
            :aria-label="t('app.settings.reminders.unfinished')"
            @update:model-value="update({ enabled: $event })"
          />
        </template>
      </SettingsListRow>
      <SettingsListRow :icon="Clock" :title="t('app.settings.reminders.time')">
        <template #trailing>
          <PopoverRoot :open="pickerOpen" @update:open="setPickerOpen">
            <PopoverTrigger as-child>
              <Button
                variant="outline"
                class="shrink-0 tabular-nums"
                :disabled="disabled"
                :aria-label="`${t('app.settings.reminders.time')} ${settings?.time ?? ''}`"
              >
                {{ settings?.time ?? '—' }}
                <ChevronDown class="size-4 shrink-0 text-muted" :stroke-width="1.8" aria-hidden="true" />
              </Button>
            </PopoverTrigger>
            <PopoverPortal>
              <PopoverContent
                align="end"
                :side-offset="8"
                :collision-padding="8"
                class="z-50 flex max-h-(--reka-popover-content-available-height) w-64 max-w-(--reka-popover-content-available-width) flex-col rounded-lg border border-line bg-surface shadow-overlay"
                @open-auto-focus="centerSelectedOptions"
              >
                <div class="grid min-h-0 grid-cols-2 gap-2 p-2">
                  <ListboxRoot
                    v-for="{ field, values } in timeFields"
                    :key="field"
                    v-model="draft[field]"
                    selection-behavior="replace"
                    :disabled="saving"
                    class="flex min-h-0 flex-col gap-1"
                  >
                    <span class="px-2 text-[13px] font-medium text-muted">
                      {{ t(`app.settings.reminders.${field}`) }}
                    </span>
                    <ListboxContent
                      :aria-label="t(`app.settings.reminders.${field}`)"
                      class="relative max-h-48 min-h-0 overflow-y-auto overscroll-contain rounded-md bg-surface-2 p-1"
                    >
                      <ListboxItem
                        v-for="value in values"
                        :key="value"
                        v-slot="{ selected }"
                        :value="value"
                        class="relative grid h-8 cursor-pointer select-none place-items-center rounded-md text-[14px] text-ink-soft tabular-nums transition-colors hover:bg-fill hover:text-ink focus-visible:-outline-offset-2 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-[state=checked]:bg-accent-soft data-[state=checked]:font-medium data-[state=checked]:text-accent-soft-foreground"
                      >
                        {{ value }}
                        <Check v-if="selected" class="absolute right-2 size-4" :stroke-width="1.8" aria-hidden="true" />
                      </ListboxItem>
                    </ListboxContent>
                  </ListboxRoot>
                </div>
                <div class="flex shrink-0 justify-end gap-2 border-t border-line-subtle p-2">
                  <PopoverClose as-child>
                    <Button variant="ghost" :disabled="saving">
                      {{ t('app.common.cancel') }}
                    </Button>
                  </PopoverClose>
                  <Button variant="primary" :disabled="!canSaveTime" @click="saveTime">
                    {{ t('app.settings.reminders.save') }}
                  </Button>
                </div>
              </PopoverContent>
            </PopoverPortal>
          </PopoverRoot>
        </template>
      </SettingsListRow>
    </SettingsSectionCard>
    <p class="px-3 text-[13px] leading-5 text-muted">
      {{ t('app.settings.reminders.description') }}
    </p>
  </div>
</template>
