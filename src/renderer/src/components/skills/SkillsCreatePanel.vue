<script setup lang="ts">
/**
 * Create tab: author a local skill from name, category, description and Markdown body, starting
 * from a blank form or one of the bundled templates; generating a draft validates and previews it
 * before installation.
 */

import type { SkillTemplateSeed } from '@shared/skills/catalog'
import type { SkillCategory } from '@shared/types'
import type { SkillDraft } from './types'
import Button from '@renderer/components/ui/Button.vue'
import Field from '@renderer/components/ui/Field.vue'
import Input from '@renderer/components/ui/Input.vue'
import Select from '@renderer/components/ui/Select.vue'
import Textarea from '@renderer/components/ui/Textarea.vue'
import { SKILL_TEMPLATES } from '@shared/skills/catalog'
import {
  isSkillCategory,
  SKILL_CATEGORIES,
  SKILL_CONTENT_MAX_LENGTH,
  SKILL_DESCRIPTION_MAX_LENGTH,
  SKILL_NAME_MAX_LENGTH,
} from '@shared/types'
import { Plus, RotateCw, Sparkles } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import SkillDraftCard from './SkillDraftCard.vue'

const props = defineProps<{
  draft: SkillDraft | null
  operating: boolean
}>()

const emit = defineEmits<{
  'update:draft': [value: SkillDraft | null]
  'open': [draft: SkillDraft]
  'install': [draft: SkillDraft]
  'clear': [draft: SkillDraft]
}>()

const { t } = useI18n()

const name = ref('')
const description = ref('')
const category = ref<SkillCategory>('craft')
const content = ref('')
const attempted = ref(false)

const categoryOptions = computed(() =>
  SKILL_CATEGORIES.map(key => ({
    value: key as string,
    label: t(`app.skills.categories.${key}`),
  })),
)

const categoryModel = computed({
  get: () => category.value as string,
  set: (value: string | undefined) => {
    if (isSkillCategory(value)) {
      category.value = value
    }
  },
})

const trimmedName = computed(() => name.value.trim())
const trimmedDescription = computed(() => description.value.trim())
const trimmedContent = computed(() => content.value.trim())

const nameError = computed(() =>
  attempted.value && !trimmedName.value
    ? t('app.skills.create.validation.nameRequired')
    : '',
)

const contentError = computed(() =>
  attempted.value && !trimmedContent.value
    ? t('app.skills.create.validation.contentRequired')
    : '',
)

const canGenerate = computed(() =>
  Boolean(trimmedName.value)
  && trimmedName.value.length <= SKILL_NAME_MAX_LENGTH
  && trimmedDescription.value.length <= SKILL_DESCRIPTION_MAX_LENGTH
  && Boolean(trimmedContent.value)
  && trimmedContent.value.length <= SKILL_CONTENT_MAX_LENGTH,
)

function generateDraft(): void {
  attempted.value = true
  if (!canGenerate.value) {
    return
  }
  emit('update:draft', {
    kind: 'created',
    fileName: '',
    name: trimmedName.value,
    description: trimmedDescription.value,
    category: category.value,
    content: trimmedContent.value,
  })
}

function applyTemplate(template: SkillTemplateSeed): void {
  attempted.value = false
  name.value = template.name
  description.value = template.description
  category.value = template.category
  content.value = template.content
  emit('update:draft', null)
}

function clearDraft(): void {
  emit('update:draft', null)
}
</script>

<template>
  <div class="-mx-1 -my-1 flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-1 py-1">
    <div class="flex items-start gap-2.5">
      <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-soft-foreground">
        <Plus class="size-[18px]" :stroke-width="1.8" />
      </span>
      <div class="min-w-0">
        <h3 class="text-[14px] font-semibold text-ink">
          {{ t('app.skills.create.title') }}
        </h3>
        <p class="mt-0.5 text-[12px] leading-5 text-muted">
          {{ t('app.skills.create.desc') }}
        </p>
      </div>
    </div>

    <div class="grid gap-3 sm:grid-cols-2">
      <Field
        id="skill-create-name"
        :label="t('app.skills.create.name')"
        :hint="nameError || `${trimmedName.length}/${SKILL_NAME_MAX_LENGTH}`"
      >
        <Input
          id="skill-create-name"
          v-model="name"
          :maxlength="SKILL_NAME_MAX_LENGTH"
          :placeholder="t('app.skills.create.namePlaceholder')"
          :invalid="Boolean(nameError)"
        />
      </Field>
      <Field :label="t('app.skills.create.category')">
        <Select
          v-model="categoryModel"
          :options="categoryOptions"
          :aria-label="t('app.skills.create.category')"
        />
      </Field>
    </div>

    <Field
      id="skill-create-description"
      :label="t('app.skills.create.description')"
      :hint="`${trimmedDescription.length}/${SKILL_DESCRIPTION_MAX_LENGTH}`"
    >
      <Input
        id="skill-create-description"
        v-model="description"
        :maxlength="SKILL_DESCRIPTION_MAX_LENGTH"
        :placeholder="t('app.skills.create.descriptionPlaceholder')"
      />
    </Field>

    <Field
      id="skill-create-content"
      :label="t('app.skills.create.content')"
      :hint="contentError || `${trimmedContent.length}/${SKILL_CONTENT_MAX_LENGTH}`"
    >
      <Textarea
        id="skill-create-content"
        v-model="content"
        :rows="7"
        :maxlength="SKILL_CONTENT_MAX_LENGTH"
        :placeholder="t('app.skills.create.contentPlaceholder')"
      />
    </Field>

    <div class="flex items-center justify-end gap-2">
      <Button
        v-if="props.draft"
        variant="outline"
        size="sm"
        @click="generateDraft"
      >
        <RotateCw class="size-3.5" :stroke-width="1.8" />
        {{ t('app.skills.create.regenerate') }}
      </Button>
      <Button variant="primary" size="sm" @click="generateDraft">
        <Sparkles class="size-3.5" :stroke-width="1.8" />
        {{ t('app.skills.create.saveDraft') }}
      </Button>
    </div>

    <p class="text-[12.5px] font-semibold text-ink">
      {{ t('app.skills.create.templates') }}
    </p>

    <div class="grid gap-2.5 sm:grid-cols-2">
      <button
        v-for="template in SKILL_TEMPLATES"
        :key="template.id"
        type="button"
        class="flex h-[78px] cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-surface p-3 text-left transition-colors hover:border-line-strong hover:bg-surface-2"
        @click="applyTemplate(template)"
      >
        <span class="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-soft-foreground">
          <Sparkles class="size-4" :stroke-width="1.8" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block truncate text-[13px] font-semibold text-ink">{{ template.name }}</span>
          <span class="mt-0.5 line-clamp-2 block text-[11.5px] leading-4 text-muted">{{ template.description }}</span>
        </span>
      </button>
    </div>

    <SkillDraftCard
      v-if="props.draft"
      :draft="props.draft"
      :install-label="t('app.skills.draft.installCreated')"
      :operating="props.operating"
      @open="(draft) => emit('open', draft)"
      @install="(draft) => emit('install', draft)"
      @clear="clearDraft"
    />
  </div>
</template>
