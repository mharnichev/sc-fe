<script setup lang="ts">
import { ClockIcon, ChevronDownIcon } from '@heroicons/vue/24/outline'
import type { RewardSettlementView } from '~/types/masterRewardsView'
import { rewardDate, rewardMoney } from '~/utils/masterRewardsView'

defineProps<{ settlements: RewardSettlementView[], loading?: boolean }>()
const expanded = ref(false)
</script>

<template>
  <BaseCard as="section" aria-label="Історія передач" class="min-w-0 space-y-3">
    <BaseButton variant="ghost" size="lg" :icon="ClockIcon" :aria-expanded="expanded" @click="expanded = !expanded">
      Історія передач
      <ChevronDownIcon aria-hidden="true" class="h-4 w-4" :class="{ 'rotate-180': expanded }" />
    </BaseButton>
    <BaseTable
      v-if="expanded"
      caption="Історія передач"
      min-width="54rem"
      dense
      :loading="loading"
      loading-label="Завантаження передач…"
      :empty="!settlements.length"
      empty-title="Підтверджених передач немає."
    >
      <template #head>
        <tr>
          <th scope="col">Передача</th>
          <th scope="col">Майстер</th>
          <th scope="col" class="!text-right">Сума</th>
          <th scope="col">Фактично передано</th>
          <th scope="col">Записано</th>
          <th scope="col">Нарахування</th>
        </tr>
      </template>
      <tr v-for="settlement in settlements" :key="settlement.id">
        <td>#{{ settlement.id }}</td>
        <td>
          <MasterProfileAvatar show-name :master-id="settlement.masterId" :master="settlement.profile" :name="settlement.master" />
        </td>
        <td class="whitespace-nowrap !text-right font-semibold tabular-nums">{{ rewardMoney(settlement.amountMinor) }}</td>
        <td>{{ rewardDate(settlement.handedAt) }}</td>
        <td>{{ rewardDate(settlement.recordedAt) }}</td>
        <td class="max-w-64 !whitespace-normal">{{ settlement.entryIds.map(id => `#${id}`).join(', ') || '—' }}</td>
      </tr>
    </BaseTable>
  </BaseCard>
</template>
