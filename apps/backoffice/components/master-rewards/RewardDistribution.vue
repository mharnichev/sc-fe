<script setup lang="ts">
import type { RewardSummary } from '~/types/masterRewards'
import { rewardMoney } from '~/utils/masterRewardsView'

const props = defineProps<{ rows: RewardSummary[] }>()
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
      <BaseButton variant="unstyled" v-for="{ row, amount } in ranked" :key="row.master_id" type="button"
        class="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-lg px-2 py-2.5 text-left text-sm hover:bg-ui-disabled md:grid-cols-[10rem_1fr_8rem]"
        :aria-pressed="active.master_id === row.master_id"
        @click="picked = row.master_id" @focus="picked = row.master_id" @pointerenter="picked = row.master_id">
        <span class="break-words">{{ row.master_name }}</span>
        <span class="col-span-2 row-start-2 flex h-3 overflow-hidden rounded-full bg-ui-disabled md:col-span-1 md:col-start-2 md:row-start-1">
          <span v-for="part in visible" :key="part.key" :style="{ width: maximum > 0 ? row[part.key] / maximum * 100 + '%' : '0%', background: part.color }" />
        </span>
        <strong class="text-right tabular-nums">{{ rewardMoney(amount) }}</strong>
      </BaseButton>
    </div>
    <BaseEmptyState v-if="!maximum" compact :title="outstanding ? 'Немає залишку за цей період.' : 'Нарахувань немає.'" />
    <div class="flex flex-wrap gap-x-5 gap-y-2 text-xs tabular-nums" aria-live="polite">
      <strong>{{ active.master_name }}</strong>
      <span v-for="part in visible" :key="part.key"><i :style="{ background: part.color }" />{{ part.label }} {{ rewardMoney(active[part.key]) }}</span>
    </div>
  </BaseCard>
</template>

<style scoped>
.reward-distribution [aria-pressed="true"] { background: var(--bo-success-surface); color: var(--bo-text-primary); box-shadow: inset 0 0 0 1px var(--bo-accent); }
i { display: inline-block; width: 0.55rem; height: 0.55rem; margin-right: 0.375rem; border-radius: 50%; }
</style>
