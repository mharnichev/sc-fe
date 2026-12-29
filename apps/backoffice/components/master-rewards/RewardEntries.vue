<script setup lang="ts">
import { ExclamationTriangleIcon } from '@heroicons/vue/24/outline'
import type { RewardEntryView } from '~/types/masterRewardsView'
import { rewardDate, rewardMoney, rewardPercent } from '~/utils/masterRewardsView'
defineProps<{ entries: RewardEntryView[], loading?: boolean, selected?: number[], admin?: boolean, disabled?: boolean, selectionDisabled?: boolean }>()
const emit = defineEmits<{ toggle: [id: number], review: [entry: RewardEntryView] }>()
const stateLabel = (entry: RewardEntryView) => entry.state === 'transferred' ? (entry.needsReview ? 'Передано · потребує рішення' : 'Передано') : entry.needsReview ? 'Потребує рішення' : 'Очікується'
</script>
<template>
  <div class="space-y-2" aria-label="Нарахування за товари">
    <BaseLoader v-if="loading" label="Завантаження нарахувань…" />
    <BaseEmptyState v-else-if="!entries.length" compact title="Нарахувань за цей період немає." />
    <BaseCard as="article" padding="sm" v-for="entry in entries" :key="entry.id">
      <div class="flex items-start gap-3">
        <BaseCheckbox v-if="admin" class="mt-1 shrink-0" :aria-label="`Обрати нарахування #${entry.id}: ${entry.product}`" :checked="selected?.includes(entry.id)" :disabled="disabled || selectionDisabled || !entry.canSettle || entry.needsReview" @change="emit('toggle', entry.id)" />
        <div class="min-w-0 flex-1"><p class="break-words font-medium">{{ entry.product }}</p><p class="mt-1 text-xs text-ui-secondary">{{ entry.master }} · {{ rewardDate(entry.soldAt) }} · Замовлення #{{ entry.orderId }} · {{ entry.quantity }} шт.</p></div>
        <strong class="shrink-0 text-sm">{{ rewardMoney(entry.rewardMinor) }}</strong>
      </div>
      <div class="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs"><span class="text-ui-secondary">База {{ rewardMoney(entry.basisMinor) }} × {{ rewardPercent(entry.rateBps) }}</span><BaseBadge dot :tone="entry.needsReview ? 'warning' : entry.state === 'transferred' ? 'success' : 'info'">{{ stateLabel(entry) }}</BaseBadge></div>
      <p v-if="entry.reason" class="mt-2 break-words text-sm text-ui-secondary">{{ entry.reason }}</p>
      <BaseButton v-if="admin" variant="ghost" class="mt-1 min-h-11 gap-2 text-xs" :disabled="disabled" @click="emit('review', entry)"><ExclamationTriangleIcon class="h-4 w-4" aria-hidden="true" />{{ entry.needsReview ? 'Розглянути позначку' : 'Позначити спір / повернення' }}</BaseButton>
    </BaseCard>
  </div>
</template>
