<script setup lang="ts">
import type { InstallContent, ModalEvents } from '../../../utils/modal-registry'
const props = defineProps<{ modelValue: boolean, content: InstallContent }>()
const emit = defineEmits<ModalEvents<'app.install'>>()
const { locale, copy } = toRefs(props.content)
</script>

<template>
  <BaseModal :model-value="modelValue" @after-leave="emit('after-leave')" @update:model-value="emit('update:modelValue', $event)" :aria-label="copy.title" max-width-class="max-w-lg" layer-class="z-[310]">
    <template #head>
      <ModalHeading :close-label="copy.close" @close="emit('update:modelValue', false)">
        {{ copy.title }}
      </ModalHeading>
    </template>
    <template #body>
      <div :lang="locale" class="space-y-5 text-sm leading-relaxed">
        <div class="flex gap-2" aria-label="Language / Мова">
          <BaseButton variant="unstyled" v-for="language in (['uk', 'en'] as const)" :key="language" type="button" :aria-pressed="locale === language" class="min-h-11 rounded-xl px-4" :class="locale === language ? 'bg-[var(--bo-surface-active)] font-semibold' : 'text-[var(--bo-text-secondary)]'" @click="locale = language">{{ language === 'uk' ? 'Українська' : 'English' }}</BaseButton>
        </div>
        <p>{{ copy.intro }}</p>
        <ol class="list-decimal space-y-4 pl-5"><li v-for="step in copy.steps" :key="step">{{ step }}</li></ol>
        <p class="text-[var(--bo-text-secondary)]">{{ copy.note }}</p>
      </div>
    </template>
  </BaseModal>
</template>
