<script setup lang="ts">
import type { ModalEvents } from '../../../utils/modal-registry'
import type { InventoryReceiptReviewInput } from './receiptTypes'

provide('compactFieldHints', true)
const props = defineProps<InventoryReceiptReviewInput & { modelValue: boolean }>()
const emit = defineEmits<ModalEvents<'inventory.receiptReview'>>()

// Keep corrections on the receipt even when the user returns without submitting.
const quantity = computed({
  get: () => props.quantity,
  set: value => emit('progress', { quantity: value, unitCost: props.unitCost }),
})
const unitCost = computed({
  get: () => props.unitCost,
  set: value => emit('progress', { quantity: props.quantity, unitCost: value }),
})
</script>

<template>
  <BaseModal :model-value="modelValue" :close-disabled="adding" @update:model-value="emit('update:modelValue', $event)" @after-leave="emit('after-leave')" style="--modal-bg: var(--bo-surface)" aria-label="Перевірка позиції" :close-on-backdrop="!adding" :close-on-escape="!adding" max-width-class="max-w-lg">
    <template #head="{ close }">
      <ModalHeading :disabled="adding" @close="close">Перевірте перед додаванням</ModalHeading>
    </template>
    <template #body>
      <form class="space-y-4" @submit.prevent="emit('resolve', true)">
        <p class="break-words font-semibold">{{ product.name }}</p>
        <p class="text-sm text-ui-secondary">Можна виправити кількість і закупівлю зараз. Збережені рядки поки не редагуються.</p>
        <BaseInput v-model.number="quantity" type="number" min="1" step="1" inputmode="numeric" label="Кількість, од." required :disabled="adding || addLocked" />
        <BaseInput v-model.number="unitCost" type="number" min="0" step="0.01" inputmode="decimal" label="Закупівля за одиницю, грн" required :disabled="adding || addLocked" />
        <p class="text-lg font-semibold">Разом: {{ ((quantity || 0) * (unitCost || 0)).toFixed(2) }} грн</p>
        <p v-if="errorMessage" role="alert" class="text-sm text-ui-danger">{{ errorMessage }}</p>
        <footer class="backoffice-modal-actions">
          <BaseButton type="submit" variant="primary" class="min-h-11 w-full" :loading="adding" :disabled="addLocked || posting">Додати до приймання</BaseButton>
          <BaseButton type="button" variant="neutral" class="min-h-11 w-full" :disabled="adding" @click="emit('update:modelValue', false)">Повернутися</BaseButton>
        </footer>
      </form>
    </template>
  </BaseModal>
</template>
