<script setup lang="ts">
import { ArrowLeftIcon, BanknotesIcon, CheckCircleIcon } from '@heroicons/vue/24/outline'
import type { ModalEvents } from '../../../utils/modal-registry'
import type { InventoryReceiptReviewInput } from './receiptTypes'

const props = defineProps<InventoryReceiptReviewInput & { modelValue: boolean }>()
const emit = defineEmits<ModalEvents<'inventory.receiptReview'>>()
const { formatMoney } = useBookingFormatting()
const paid = ref(false)
const units = computed(() => props.lines.reduce((sum, line) => sum + line.quantity, 0))
function confirm() {
  emit('progress', props.allowPayment && paid.value)
  emit('resolve', true)
}
</script>

<template>
  <BaseModal :model-value="modelValue" :close-disabled="posting" :close-on-backdrop="!posting" :close-on-escape="!posting"
    aria-label="Перевірка приймання" max-width-class="max-w-lg"
    @update:model-value="emit('update:modelValue', $event)" @after-leave="emit('after-leave')">
    <template #head="{ close }">
      <ModalHeading :disabled="posting" @close="close">Провести приймання №{{ receiptId }}?</ModalHeading>
    </template>
    <template #body>
      <form class="space-y-4" @submit.prevent="confirm">
        <ul class="divide-y divide-ui">
          <li v-for="line in lines" :key="line.id" class="flex items-center justify-between gap-3 py-2">
            <span class="min-w-0 break-words">{{ line.name }} · {{ line.quantity }} шт.</span>
            <span class="shrink-0 tabular-nums">{{ formatMoney(line.total) }}</span>
          </li>
        </ul>
        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-ui pt-3">
          <span>На склад · {{ units }} шт.</span>
          <strong class="text-xl tabular-nums">{{ formatMoney(total) }}</strong>
        </div>
        <BaseCheckbox v-if="allowPayment" v-model="paid" :disabled="posting">
          <BanknotesIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
          Оплачено · записати витрату в журнал
        </BaseCheckbox>
        <p class="text-sm text-ui-secondary" role="status">
          {{ paid ? `У журналі буде створено витрату на ${formatMoney(total)}. Якщо оплату вже внесено вручну, зніміть позначку.` : 'Залишки збільшаться без запису витрати в журналі.' }}
        </p>
        <p v-if="errorMessage" role="alert" class="text-sm text-ui-danger">{{ errorMessage }}</p>
        <footer class="backoffice-modal-actions">
          <BaseButton variant="neutral" size="lg" :disabled="posting" @click="emit('update:modelValue', false)" :icon="ArrowLeftIcon">Повернутися</BaseButton>
          <BaseButton type="submit" variant="primary" size="lg" :loading="posting" :icon="CheckCircleIcon">Провести</BaseButton>
        </footer>
      </form>
    </template>
  </BaseModal>
</template>
