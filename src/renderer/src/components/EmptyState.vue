<script setup lang="ts">
/**
 * Empty-list guidance for the first launch and for filters without matches.
 */

import { ListTodo } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  variant: 'first' | 'active' | 'completed'
}>()

const emit = defineEmits<{
  action: []
}>()

const { t } = useI18n()

const title = computed(() => {
  if (props.variant === 'first') {
    return t('empty.firstTitle')
  }
  return props.variant === 'active'
    ? t('empty.activeTitle')
    : t('empty.completedTitle')
})

const description = computed(() => {
  if (props.variant === 'first') {
    return t('empty.firstDescription')
  }
  return props.variant === 'active'
    ? t('empty.activeDescription')
    : t('empty.completedDescription')
})

const action = computed(() => props.variant === 'first'
  ? t('empty.firstAction')
  : t('empty.viewAll'))
</script>

<template>
  <div class="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
    <ListTodo :size="20" :stroke-width="1.5" class="text-fg-muted" aria-hidden="true" />
    <h2 class="mt-3 text-ui font-medium text-fg">
      {{ title }}
    </h2>
    <p class="mt-1 max-w-[40ch] text-body text-fg-muted">
      {{ description }}
    </p>
    <button
      type="button"
      class="mt-4 inline-flex h-8 items-center rounded-md border border-line px-3 text-ui text-fg transition-colors duration-100 hover:bg-state-hover active:bg-state-pressed"
      @click="emit('action')"
    >
      {{ action }}
    </button>
  </div>
</template>
