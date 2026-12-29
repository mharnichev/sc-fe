<script setup lang="ts">
import { ClockIcon, ChevronDownIcon } from '@heroicons/vue/24/outline'
import type { RewardSettlementView } from '~/types/masterRewardsView'
import { rewardDate, rewardMoney } from '~/utils/masterRewardsView'

defineProps<{ settlements: RewardSettlementView[], loading?: boolean }>()
const expanded = ref(false)
</script>

<template>
  <BaseCard as="section" aria-label="Історія передач" class="space-y-3">
    <BaseButton variant="ghost" size="lg" :icon="ClockIcon" :aria-expanded="expanded" @click="expanded = !expanded">
      Історія передач
      <ChevronDownIcon aria-hidden="true" class="h-4 w-4" :class="{ 'rotate-180': expanded }" />
    </BaseButton>
    <template v-if="expanded">
      <BaseLoader v-if="loading" label="Завантаження передач…" />
      <BaseEmptyState v-else-if="!settlements.length" compact title="Підтверджених передач немає." />
      <BaseCard v-for="settlement in settlements" :key="settlement.id" variant="subtle" padding="sm" as="article" class="space-y-1 text-sm">
        <div class="flex flex-wrap justify-between gap-2">
          <p class="font-medium">Передача #{{ settlement.id }}</p>
          <strong>{{ rewardMoney(settlement.amountMinor) }}</strong>
        </div>
        <MasterProfileAvatar show-name :master-id="settlement.masterId" :master="settlement.profile" :name="settlement.master" />
        <p>Фактично передано: {{ rewardDate(settlement.handedAt) }}</p>
        <p class="text-xs text-ui-secondary">Записано: {{ rewardDate(settlement.recordedAt) }} · Нарахування: {{ settlement.entryIds.map(id => `#${id}`).join(', ') }}</p>
      </BaseCard>
    </template>
  </BaseCard>
</template>
