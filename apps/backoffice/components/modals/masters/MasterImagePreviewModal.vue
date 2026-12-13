<script setup lang="ts">
import type { ModalEvents } from '../../../utils/modal-registry'

defineProps<{ modelValue: boolean, url: string, alt: string }>()
const emit = defineEmits<ModalEvents<'master.preview'>>()
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    max-width-class="max-w-6xl"
    :aria-label="alt || 'Перегляд зображення'"
    @update:model-value="emit('update:modelValue', $event)"
    @after-leave="emit('after-leave')"
  >
    <template #head="{ close }">
      <ModalHeading close-label="Закрити перегляд" @close="close">
        {{ alt }}
      </ModalHeading>
    </template>
    <template #body>
      <img :src="url" :alt="alt" class="mx-auto max-h-[75dvh] max-w-full rounded-xl object-contain">
    </template>
  </BaseModal>
</template>
