<script setup lang="ts">
import type { DashboardCreatedBooking } from '~/utils/adminDashboardContract'

type Source = DashboardCreatedBooking['source']
const props = defineProps<{
  rows: DashboardCreatedBooking[]
  labels: Record<Source, string>
  from: string
  days: number
}>()
const { addDaysInput } = useBookingFormatting()
const colors: Record<Source, string> = {
  web: 'var(--bo-accent)',
  telegram: 'var(--bo-info)',
  backoffice: 'var(--bo-warning)',
  unknown: 'var(--bo-text-muted)',
}
const sources = Object.keys(colors) as Source[]
const dateKey = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv' })
const selected = ref('')
const series = computed(() => {
  if (!Number.isInteger(props.days) || props.days < 1 || props.days > 366 || !props.rows.length) return null
  const dates = Array.from({ length: props.days }, (_, i) => ({
    date: addDaysInput(props.from, i),
    total: 0,
    counts: { web: 0, telegram: 0, backoffice: 0, unknown: 0 },
  }))
  const byDate = new Map(dates.map(day => [day.date, day]))
  const totals = { web: 0, telegram: 0, backoffice: 0, unknown: 0 }
  for (const row of props.rows) {
    const day = byDate.get(dateKey.format(new Date(row.created_at)))
    if (!day) return null
    day.total++
    day.counts[row.source]++
    totals[row.source]++
  }
  const peak = dates.reduce((best, day) => day.total > best.total ? day : best)
  return { dates, totals, peak, active: byDate.get(selected.value) ?? peak }
})
</script>

<template>
  <div v-if="series" class="liquid-glass rounded-xl p-4">
    <div class="flex flex-wrap gap-x-5 gap-y-2 text-sm">
      <span v-for="key in sources" :key="key" class="flex items-center gap-2">
        <i class="h-2 w-2 rounded-full" :style="{ background: colors[key] }" />
        {{ labels[key] }} <strong>{{ series.totals[key] }}</strong>
      </span>
    </div>
    <div class="my-3 flex gap-1 overflow-x-auto pb-1">
      <button v-for="day in series.dates" :key="day.date" type="button"
        class="flex min-w-8 max-w-16 flex-1 flex-col items-center gap-1 rounded-md py-2 text-xs hover:bg-ui-disabled aria-pressed:bg-ui-disabled"
        :aria-label="day.date + ' · ' + day.total" :aria-pressed="series.active === day" @click="selected = day.date">
        {{ day.total }}
        <span class="flex h-28 w-2/3 flex-col-reverse overflow-hidden rounded">
          <span v-for="key in sources" :key="key" :style="{ height: day.counts[key] / series.peak.total * 100 + '%', background: colors[key] }" />
        </span>
        {{ day.date.slice(-2) }}.{{ day.date.slice(5, 7) }}
      </button>
    </div>
    <p class="text-xs text-ui-secondary" aria-live="polite">
      {{ series.active.date }}
      <span v-for="key in sources" :key="key"> · {{ labels[key] }} {{ series.active.counts[key] }}</span>
    </p>
  </div>
</template>
