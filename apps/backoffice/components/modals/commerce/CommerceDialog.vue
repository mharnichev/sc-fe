<script setup lang="ts">
import { onMounted, type FunctionalComponent } from 'vue'
import type { CommerceKey, ModalEvents } from '../../../utils/modal-registry'
import { commerceContent, type CommerceDialogInput } from './useCommerceDialog'

const props = defineProps<CommerceDialogInput & { modelValue: boolean }>()
const emit = defineEmits<ModalEvents<CommerceKey>>()
const content = commerceContent(props.token)
const DialogHeading: FunctionalComponent<{ close: () => void }> = scope => content?.slots.head?.(scope) ?? []
const DialogBody: FunctionalComponent<{ close: () => void }> = scope => content?.slots.body?.(scope) ?? []

onMounted(() => {
  if (!content) emit('update:modelValue', false)
})
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    :aria-label="content?.props.dialogLabel"
    :compact="content?.props.compact"
    :max-width-class="content?.props.maxWidthClass"
    :close-disabled="content?.props.busy"
    :close-on-escape="!content?.props.busy"
    :close-on-backdrop="!content?.props.busy"
    @update:model-value="emit('update:modelValue', $event)"
    @after-leave="emit('after-leave')"
  >
    <template #head="{ close }"><DialogHeading :close="close" /></template>
    <template #body="{ close }"><DialogBody :close="close" /></template>
  </BaseModal>
</template>
