<script setup lang="ts">
import type { Master } from '~/composables/useBackofficeApi'
import type { RewardSummary } from '~/types/masterRewards'
import { rewardMoney } from '~/utils/masterRewardsView'

const props = defineProps<{ rows: RewardSummary[], profiles: Map<number, Master> }>()
const outstanding = ref(false)
const statuses = [
  { key: 'transferred_minor', label: 'Передано', color: 'var(--bo-accent)' },
  { key: 'pending_minor', label: 'До передачі', color: 'var(--bo-info)' },
  { key: 'held_minor', label: 'На розгляді', color: 'var(--bo-warning)' },
] as const
const visible = computed(() => outstanding.value ? statuses.slice(1) : statuses)
const ranked = computed(() => props.rows.map(row => ({
  row, amount: outstanding.value ? row.balance_minor : row.accrued_minor,
})).sort((a, b) => b.amount - a.amount))
const maximum = computed(() => ranked.value[0]?.amount || 0)
const picked = ref<number>()
const active = computed(() => ranked.value.find(item => item.row.master_id === picked.value)?.row ?? ranked.value[0]?.row)
</script>

<template>
  <BaseCard v-if="active" variant="subtle" padding="sm" class="reward-distribution space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="text-sm font-semibold">Винагороди за майстрами</h3>
      <BaseSegmentedControl v-model="outstanding" aria-label="Показник винагороди" class="grid-cols-2"
        :options="[{ value: false, label: 'Нараховано' }, { value: true, label: 'Залишок' }]" />
    </div>
    <div class="flex flex-wrap gap-3 text-xs text-ui-secondary">
      <span v-for="part in visible" :key="part.key"><i :style="{ background: part.color }" />{{ part.label }}</span>
    </div>
    <div class="max-h-72 overflow-y-auto">
      <div v-for="{ row, amount } in ranked" :key="row.master_id"
        class="grid items-center gap-x-3 gap-y-1 py-1 md:grid-cols-[12rem_minmax(0,1fr)]"
        @pointerenter="picked = row.master_id">
        <MasterProfileAvatar show-name :master-id="row.master_id" :master="profiles.get(row.master_id)" :name="row.master_name" />
        <BaseButton :variant="active.master_id === row.master_id ? 'neutral' : 'ghost'" block
          :aria-label="`Показати розподіл: ${row.master_name}, ${rewardMoney(amount)}`"
          :aria-pressed="active.master_id === row.master_id"
          @click="picked = row.master_id" @focus="picked = row.master_id">
          <span class="flex h-3 flex-1 overflow-hidden rounded-full bg-ui-disabled">
            <span v-for="part in visible" :key="part.key" :style="{ width: maximum > 0 ? row[part.key] / maximum * 100 + '%' : '0%', background: part.color }" />
          </span>
          <strong class="min-w-24 text-right tabular-nums">{{ rewardMoney(amount) }}</strong>
        </BaseButton>
      </div>
    </div>
    <BaseEmptyState v-if="!maximum" compact :title="outstanding ? 'Немає залишку за цей період.' : 'Нарахувань немає.'" />
    <div class="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs tabular-nums" aria-live="polite">
      <MasterProfileAvatar show-name :master-id="active.master_id" :master="profiles.get(active.master_id)" :name="active.master_name" />
      <span v-for="part in visible" :key="part.key"><i :style="{ background: part.color }" />{{ part.label }} {{ rewardMoney(active[part.key]) }}</span>
    </div>
  </BaseCard>
</template>

<style scoped>
i { display: inline-block; width: 0.55rem; height: 0.55rem; margin-right: 0.375rem; border-radius: 50%; }
</style>
