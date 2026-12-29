<script setup lang="ts">
import { useCommerceDialog } from '~/components/modals/commerce/useCommerceDialog'
import type { RewardEntryView } from '~/types/masterRewardsView'
const props = defineProps<{ entry: RewardEntryView | null, pending: boolean, error?: string, recoverable?: boolean }>()
const emit = defineEmits<{ close: [], confirm: [reason: string] }>()
const reason = ref('')
watch(() => props.entry?.id, () => { reason.value = '' })
const EntryDialog = useCommerceDialog('rewards.review')
const EntryContent = EntryDialog.Content
</script>
<template>
  <EntryContent :identity="entry?.id" dialog-label="Спір або повернення" :busy="pending" @dismiss="emit('close')">
    <template #head><ModalHeading hide-close>{{ entry?.needsReview ? 'Зняти позначку після розгляду' : 'Потрібне ручне рішення' }}</ModalHeading></template>
    <template #body><form class="space-y-4" @submit.prevent="emit('confirm', reason.trim())"><p class="break-words text-sm">Нарахування #{{ entry?.id }} · {{ entry?.product }}</p><p class="text-sm text-ui-secondary">{{ entry?.needsReview ? 'Зняття позначки фіксує ваше ручне рішення. Сервер окремо перевіряє інші блокування.' : 'Закриття нарахування буде заблоковано.' }} Якщо гроші вже передано, позначка не створює борг і не утримує інші винагороди.</p><BaseInput v-model="reason" label="Підстава спору або повернення" required maxlength="1000" :disabled="pending || recoverable" /><BaseNotice v-if="error" role="alert" tone="danger">{{ error }}</BaseNotice><footer class="backoffice-modal-actions"><BaseButton variant="neutral" size="lg" :disabled="pending" @click="emit('close')">Закрити</BaseButton><BaseButton type="submit" variant="primary" size="lg" :loading="pending" :disabled="!recoverable && !reason.trim()">{{ recoverable ? 'Відновити той самий запит' : (entry?.needsReview ? 'Зняти позначку' : 'Позначити для розгляду') }}</BaseButton></footer></form></template>
  </EntryContent>
</template>
