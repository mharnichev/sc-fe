<script setup lang="ts">
import { useCommerceDialog } from '~/components/modals/commerce/useCommerceDialog'
import type { Master } from '~/composables/useBackofficeApi'
import type { RewardEntryView } from '~/types/masterRewardsView'
import { rewardDate, rewardMoney } from '~/utils/masterRewardsView'
const props = defineProps<{ profile?: Master, masterId: number, entries: RewardEntryView[], masterName: string, amountMinor: number, pending: boolean, error?: string, recoverable?: boolean }>()
const emit = defineEmits<{ close: [], confirm: [actualDate: string, reason: string] }>()
const actualDate = ref(''), reason = ref(''), confirmed = ref(false)
const submit = () => { if (props.recoverable || (confirmed.value && actualDate.value && reason.value.trim() && props.entries.length)) emit('confirm', actualDate.value, reason.value.trim()) }
const TransferDialog = useCommerceDialog('rewards.transfer')
const TransferContent = TransferDialog.Content
</script>
<template>
  <TransferContent :identity="masterId" dialog-label="Підтвердити передачу винагороди" max-width-class="max-w-2xl" :busy="pending" @dismiss="emit('close')">
    <template #head><ModalHeading hide-close>Підтвердити передачу</ModalHeading></template>
    <template #body>
      <form class="space-y-4" @submit.prevent="submit">
        <BaseNotice tone="warning">Гроші передаються вручну поза системою. Ця дія лише записує факт передачі.</BaseNotice>
        <MasterProfileAvatar show-name :master-id="masterId" :master="profile" :name="masterName" />
        <ul class="max-h-64 space-y-2 overflow-y-auto text-sm"><li v-for="entry in entries" :key="entry.id"><BaseCard variant="subtle" padding="sm" class="flex justify-between gap-3"><span class="min-w-0 break-words">#{{ entry.id }} · {{ entry.product }}<span class="mt-1 block text-xs text-ui-secondary">{{ rewardDate(entry.soldAt) }} · Замовлення #{{ entry.orderId }}</span></span><strong class="shrink-0">{{ rewardMoney(entry.rewardMinor) }}</strong></BaseCard></li></ul>
        <p class="flex justify-between gap-2 border-t border-ui pt-3 font-semibold"><span>Разом до передачі</span><span>{{ rewardMoney(amountMinor) }}</span></p>
        <BaseInput v-model="actualDate" type="datetime-local" label="Дата та час фактичної передачі" required :disabled="pending || recoverable" />
        <BaseInput v-model="reason" label="Підстава запису про передачу" required maxlength="1000" :disabled="pending || recoverable" />
        <BaseCheckbox v-model="confirmed" :disabled="pending || recoverable">Я фактично передав/передала цю суму майстру за перелічені нарахування.</BaseCheckbox>
        <BaseNotice v-if="error" role="alert" tone="danger">{{ error }}</BaseNotice>
        <footer class="backoffice-modal-actions"><BaseButton variant="neutral" size="lg" :disabled="pending" @click="emit('close')">Закрити</BaseButton><BaseButton type="submit" variant="primary" size="lg" :loading="pending" :disabled="!recoverable && (!confirmed || !actualDate || !reason.trim() || !entries.length)">{{ recoverable ? 'Відновити той самий запит' : 'Підтвердити передачу' }}</BaseButton></footer>
      </form>
    </template>
  </TransferContent>
</template>
