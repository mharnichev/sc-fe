<script setup lang="ts">
import type { DashboardHourlyLoad } from '~/utils/adminDashboardContract'

const props = defineProps<{ rows: DashboardHourlyLoad[] }>()
const { formatDuration } = useBookingFormatting()
const days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд']
const hourLabel = (hour: number) => String(hour).padStart(2, '0')
const selected = ref<number | null>(null)
const cells = computed(() => new Map(props.rows.map(row => {
  const key = row.weekday * 24 + row.hour
  const rate = Math.round(row.booked_minutes * 100 / row.available_minutes)
  const label = `${days[row.weekday - 1]} · ${hourLabel(row.hour)}:00–${hourLabel(row.hour + 1)}:00`
  return [key, { key, label, rate, detail: `${formatDuration(row.booked_minutes)} із ${formatDuration(row.available_minutes)}` }]
})))
const hours = computed(() => {
  const values = props.rows.map(row => row.hour)
  const start = Math.min(...values)
  return Array.from({ length: Math.max(...values) - start + 1 }, (_, i) => start + i)
})
const peak = computed(() => [...cells.value.values()].sort((a, b) => b.rate - a.rate)[0])
const active = computed(() => cells.value.get(selected.value ?? -1) ?? peak.value)
const matrix = computed(() => days.map((day, i) => ({
  day, columns: hours.value.map(hour => cells.value.get((i + 1) * 24 + hour)),
})))
</script>

<template>
  <section class="min-w-0 rounded-2xl border border-ui bg-ui-surface p-4">
    <h2 class="text-lg font-semibold">Завантаження за годинами</h2>
    <p class="mt-1 text-xs text-ui-muted">Частка зайнятого часу, % · час Києва</p>
    <template v-if="active">
      <div class="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-ui-secondary">
        <span>— Немає графіка</span>
        <span class="flex items-center gap-2">0% <i class="scale" /> 100%</span>
      </div>
      <div class="my-4 overflow-x-auto">
        <div class="heat-grid grid gap-1 text-center text-xs" :style="{ '--hours': hours.length }">
          <span />
          <span v-for="hour in hours" :key="hour" class="text-ui-muted">{{ hourLabel(hour) }}</span>
          <template v-for="row in matrix" :key="row.day">
            <span class="sticky left-0 grid items-center bg-ui-surface text-left text-ui-secondary">{{ row.day }}</span>
            <template v-for="(cell, i) in row.columns" :key="i">
              <button v-if="cell" type="button" class="cell" :style="{ '--load': cell.rate + '%' }"
                :aria-label="cell.label + ' · ' + cell.rate + '% · ' + cell.detail" :aria-pressed="active.key === cell.key"
                @click="selected = cell.key" @pointerenter="selected = cell.key" @focus="selected = cell.key">
                {{ cell.rate }}
              </button>
              <span v-else class="grid h-7 place-items-center text-ui-muted">—</span>
            </template>
          </template>
        </div>
      </div>
      <p aria-live="polite" class="flex flex-wrap items-center gap-2 rounded-xl bg-ui-disabled p-3 text-xs text-ui-secondary">
        <strong class="text-ui-primary">{{ active.label }}</strong>
        <span>{{ active.detail }}</span>
        <strong class="ml-auto text-ui-primary">{{ active.rate }}%</strong>
      </p>
    </template>
    <p v-else class="my-10 text-center text-sm text-ui-muted">За цей період немає доступних робочих годин.</p>
  </section>
</template>

<style scoped>
section { container-type: inline-size; --cold: var(--bo-disabled-bg); --hot: color-mix(in srgb, var(--bo-accent) 73%, var(--bo-surface)); }
.heat-grid { grid-template-columns: 1.7rem repeat(var(--hours), minmax(2rem, 1fr)); }
@container (max-width: 29rem) {
  .heat-grid {
    grid-auto-flow: column;
    grid-template-rows: 1.25rem repeat(var(--hours), 1.875rem);
    grid-template-columns: 1.5rem repeat(7, minmax(0, 1fr));
    align-items: center;
    font-size: 11px;
  }
}
.scale { width: 6rem; height: 8px; border-radius: 1rem; background: linear-gradient(to right, var(--cold), var(--hot)); }
.cell { height: 1.75rem; border-radius: 0.375rem; font-weight: 600; font-variant-numeric: tabular-nums; background: color-mix(in srgb, var(--hot) var(--load), var(--cold)); }
.cell[aria-pressed=true], .cell:focus-visible { outline: 2px solid var(--bo-text-primary); outline-offset: -2px; }
</style>
