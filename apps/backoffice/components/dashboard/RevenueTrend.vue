<script setup lang="ts">
import type { DashboardDailyRevenue } from '~/utils/adminDashboardContract'

const props = defineProps<{ rows: DashboardDailyRevenue[] }>()
const { formatMoney } = useBookingFormatting()
const selected = ref<number | null>(null)
const comparison = computed(() => props.rows[0]?.previous_day != null)
const peak = computed(() => props.rows.reduce((best, row, index) =>
  Number(row.gross_revenue) > Number(props.rows[best]?.gross_revenue) ? index : best, 0))
const index = computed(() => Math.min(selected.value ?? peak.value, props.rows.length - 1))
const active = computed(() => props.rows[index.value])
const scale = computed(() => {
  const values = props.rows.flatMap(row => [Number(row.gross_revenue), Number(row.previous_gross_revenue)])
  const low = Math.min(0, ...values)
  const high = Math.max(0, ...values)
  const unit = 10 ** Math.floor(Math.log10((high - low || 4) / 4))
  const step = Math.ceil((high - low || 4) / 4 / unit) * unit
  const min = Math.floor(low / step) * step
  const max = Math.ceil(high / step) * step || (min === 0 ? 4 : 0)
  return { min, max, ticks: Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => max - i * step) }
})
const x = (i: number) => props.rows.length === 1 ? 50 : i * 100 / (props.rows.length - 1)
const y = (value: number | string | null) => 100 * (scale.value.max - Number(value)) / (scale.value.max - scale.value.min)
const points = (key: 'gross_revenue' | 'previous_gross_revenue') =>
  props.rows.map((row, i) => `${x(i)},${y(row[key])}`).join(' ')
const currentLine = computed(() => points('gross_revenue'))
const previousLine = computed(() => points('previous_gross_revenue'))
const labels = computed(() => {
  const count = Math.min(5, props.rows.length)
  return Array.from({ length: count }, (_, i) => Math.round(i * (props.rows.length - 1) / Math.max(1, count - 1)))
})
const dateLabel = (date: string) => date.slice(8) + '.' + date.slice(5, 7)
const compact = new Intl.NumberFormat('uk-UA', { notation: 'compact', maximumFractionDigits: 2 })
const choose = (event: PointerEvent) => {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const point = Math.round((event.clientX - box.left) / box.width * (props.rows.length - 1))
  selected.value = Math.max(0, Math.min(props.rows.length - 1, point))
}
</script>

<template>
  <section v-if="active" class="min-w-0 rounded-2xl border border-ui bg-ui-surface p-4">
    <h2 class="text-lg font-semibold">Виручка за днями</h2>
    <p class="mt-1 text-xs text-ui-muted">Завершені візити · грн · час Києва</p>
    <div class="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-ui-secondary">
      <span><i class="key" />Вибраний період</span>
      <span v-if="comparison"><i class="key previous" />Попередній період</span>
    </div>
    <div class="plot" role="slider" tabindex="0" aria-label="Виручка за день" :aria-valuemin="1"
      :aria-valuemax="rows.length" :aria-valuenow="index + 1"
      :aria-valuetext="active.day + ' · ' + formatMoney(active.gross_revenue)"
      @pointerdown="choose" @pointermove="choose"
      @keydown.left.prevent="selected = Math.max(0, index - 1)" @keydown.right.prevent="selected = Math.min(rows.length - 1, index + 1)"
      @keydown.home.prevent="selected = 0" @keydown.end.prevent="selected = rows.length - 1">
      <span v-for="tick in scale.ticks" :key="tick" class="grid-line" :style="{ top: y(tick) + '%' }">
        <span>{{ compact.format(tick) }}</span>
      </span>
      <svg v-if="rows.length > 1" viewBox="0 0 100 100" preserveAspectRatio="none" class="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id="revenue-area" x2="0" y2="1">
            <stop stop-color="var(--bo-accent)" stop-opacity=".36" />
            <stop offset="1" stop-color="var(--bo-accent)" stop-opacity=".02" />
          </linearGradient>
        </defs>
        <polygon :points="`0,${y(0)} ${currentLine} 100,${y(0)}`" fill="url(#revenue-area)" />
        <polyline v-if="comparison" :points="previousLine" vector-effect="non-scaling-stroke" stroke="var(--bo-text-muted)" stroke-dasharray="5 5" stroke-width="2" fill="none" />
        <polyline :points="currentLine" vector-effect="non-scaling-stroke" stroke="var(--bo-accent)" stroke-width="2.5" stroke-linejoin="round" fill="none" />
      </svg>
      <span class="absolute inset-y-0 border-l border-dashed border-ui" :style="{ left: x(index) + '%' }" />
      <span v-if="comparison" class="dot previous" :style="{ left: x(index) + '%', top: y(active.previous_gross_revenue) + '%' }" />
      <span class="dot" :style="{ left: x(index) + '%', top: y(active.gross_revenue) + '%' }" />
      <span v-for="i in labels" :key="i" class="absolute top-full mt-2 -translate-x-1/2" :style="{ left: x(i) + '%' }">{{ dateLabel(rows[i]?.day ?? '') }}</span>
    </div>
    <div class="flex flex-wrap gap-x-5 gap-y-1 rounded-xl bg-ui-disabled p-3 text-xs text-ui-secondary">
      <span><i class="key" />{{ dateLabel(active.day) }} <strong class="ml-1 text-ui-primary">{{ formatMoney(active.gross_revenue) }}</strong></span>
      <span v-if="active.previous_day"><i class="key previous" />{{ dateLabel(active.previous_day) }} <strong class="ml-1">{{ formatMoney(active.previous_gross_revenue) }}</strong></span>
    </div>
  </section>
</template>

<style scoped>
.plot { position: relative; margin: 1.75rem 1.25rem 2.75rem 3.5rem; height: 11rem; font-size: 11px; color: var(--bo-text-secondary); touch-action: pan-y; cursor: crosshair; user-select: none; }
@media (min-width: 1280px) { .plot { height: 12.5rem; } }
.grid-line { position: absolute; width: 100%; border-top: 1px solid var(--bo-border); }
.grid-line span { position: absolute; right: calc(100% + 8px); transform: translateY(-50%); white-space: nowrap; }
.key { display: inline-block; width: 16px; border-top: 3px solid var(--bo-accent); margin-right: 6px; vertical-align: middle; }
.key.previous { border-top: 2px dashed var(--bo-text-muted); }
.dot { position: absolute; transform: translate(-50%, -50%); width: 11px; height: 11px; border-radius: 50%; background: var(--bo-accent); border: 2px solid var(--bo-surface); }
.dot.previous { background: var(--bo-text-secondary); }
</style>
