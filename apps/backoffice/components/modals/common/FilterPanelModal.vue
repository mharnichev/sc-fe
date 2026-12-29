<script setup lang="ts">
import type { FilterPanelInput, ModalEvents } from '../../../utils/modal-registry'

const props = defineProps<FilterPanelInput & { modelValue: boolean }>()
const emit = defineEmits<ModalEvents<'common.filters'>>()
const target = ref<HTMLElement | null>(null)

// Keep the form attached during the leave transition.
onMounted(() => props.setTarget(target.value))
onBeforeUnmount(() => props.setTarget(null))
</script>

<template>
  <BaseModal :model-value="modelValue" :dialog-id="dialogId" :aria-label="title" body-class="flex min-h-0 flex-1 flex-col"
    @update:model-value="emit('update:modelValue', $event)" @after-leave="emit('after-leave')">
    <template #head="{ close, titleId }">
      <ModalHeading :title-id="titleId" close-label="Закрити фільтри" @close="close">{{ title }}</ModalHeading>
    </template>
    <template #body>
      <div ref="target" class="flex min-h-0 flex-1 flex-col" />
    </template>
  </BaseModal>
</template>
