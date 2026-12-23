<script setup lang="ts">
import type { BalanceEntry } from '~/utils/modal-registry'

const props = defineProps<{
  entries: (BalanceEntry & { day: string })[]
  month: string
  day: string
  kind: string
  money: (value: bigint) => string
}>()
const picked = ref('')
const latestEntry = computed(() => props.entries.reduce((latest, entry) => entry.day > latest ? entry.day : latest, ''))
const days = computed(() => {
  const [year, month] = props.month.split('-').map(Number)
  const size = new Date(Number(year), Number(month), 0).getDate()
  const rows = Array.from({ length: size }, (_, i) => ({
    date: props.month + '-' + String(i + 1).padStart(2, '0'),
    income: BigInt(0), expense: BigInt(0),
  }))
  for (const entry of props.entries) {
    const row = rows[Number(entry.day.slice(-2)) - 1]
    if (row && row.date === entry.day) row[entry.kind] += BigInt(entry.amount_minor)
  }
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv' }).format(new Date())
  return rows.filter(row => props.day ? row.date === props.day : row.date <= today || row.date <= latestEntry.value)
})
const max = computed(() => Math.max(1, ...days.value.flatMap(row => [Number(row.income), Number(row.expense)])))
const active = computed(() => days.value.find(row => row.date === picked.value)
  ?? days.value.find(row => row.date === latestEntry.value))
const height = (value: bigint) => value ? Math.max(1, Number(value) / max.value * 100) + '%' : '0%'
const dateLabel = (date: string) => date.slice(-2) + '.' + date.slice(5, 7)
</script>

<template>
  <BaseCard v-if="active" as="section" padding="sm" class="balance-movement">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="font-semibold">Рух коштів за днями <span class="text-xs font-normal text-ui-muted">· {{ month }}</span></h2>
      <div class="flex gap-4 text-xs text-ui-secondary">
        <span v-if="kind !== 'expense'"><i class="bg-ui-accent" />Доходи</span>
        <span v-if="kind !== 'income'"><i class="out" />Витрати</span>
      </div>
    </div>
    <div class="my-3 flex justify-center">
      <button v-for="(row, i) in days" :key="row.date" type="button" :aria-pressed="active.date === row.date"
        :aria-label="[dateLabel(row.date), kind !== 'expense' && 'Доходи ' + money(row.income), kind !== 'income' && 'Витрати ' + money(row.expense)].filter(Boolean).join(' · ')"
        class="min-w-0 max-w-24 flex-1 rounded-lg py-2 hover:bg-ui-disabled"
        @click="picked = row.date" @focus="picked = row.date" @pointerenter="picked = row.date">
        <span v-if="kind !== 'expense'" class="flex h-24 items-end justify-center">
          <span class="w-3/5 max-w-9 rounded-t bg-ui-accent" :style="{ height: height(row.income) }" />
        </span>
        <span class="block border-t border-ui" />
        <span v-if="kind !== 'income'" class="flex h-24 justify-center">
          <span class="out w-3/5 max-w-9 rounded-b" :style="{ height: height(row.expense) }" />
        </span>
        <span class="mt-2 block text-[11px] text-ui-secondary">{{ i % Math.ceil(days.length / 9) === 0 ? row.date.slice(-2) : ' ' }}</span>
      </button>
    </div>
    <div aria-live="polite" class="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl bg-ui-disabled p-3 text-xs tabular-nums sm:text-sm">
      <strong>{{ dateLabel(active.date) }}</strong>
      <span v-if="kind !== 'expense'"><i class="bg-ui-accent" />Доходи {{ money(active.income) }}</span>
      <span v-if="kind !== 'income'"><i class="out" />Витрати {{ money(active.expense) }}</span>
      <strong v-if="!kind" class="sm:ml-auto">Різниця {{ money(active.income - active.expense) }}</strong>
    </div>
  </BaseCard>
</template>

<style scoped>
button[aria-pressed="true"] { background: var(--bo-success-surface); color: var(--bo-text-primary); box-shadow: inset 0 0 0 1px var(--bo-accent); }
i { display: inline-block; width: 0.55rem; height: 0.55rem; margin-right: 0.375rem; border-radius: 50%; }
.out { background: color-mix(in srgb, var(--bo-danger) 65%, var(--bo-text-primary)); }
</style>
