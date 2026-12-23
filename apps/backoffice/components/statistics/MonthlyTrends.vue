<script setup lang="ts">
import type { BarberMonthlyStatisticsResponse } from '~/composables/useBackofficeApi'

const props = defineProps<{ report: BarberMonthlyStatisticsResponse }>()
const { formatMoney, todayInput } = useBookingFormatting()
const today = todayInput()
const rows = computed(() => props.report.workload_by_day.filter(row => row.date <= today))
const visits = ref(false)
const selected = ref<number | null>(null)
const values = computed(() => rows.value.map(row => Number(visits.value ? row.completed_appointments : row.revenue)))
const peak = computed(() => Math.max(0, ...values.value))
const ceiling = computed(() => {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(peak.value / 4 || 1)))
  return Math.max(4, Math.ceil(peak.value / 4 / step) * step * 4)
})
const current = computed(() => selected.value ?? Math.max(0, values.value.indexOf(peak.value)))
const active = computed(() => rows.value[current.value])
const x = (index: number) => rows.value.length < 2 ? 50 : index * 100 / (rows.value.length - 1)
const y = (value: number) => 100 - value * 100 / ceiling.value
const line = computed(() => values.value.map((value, i) => x(i) + ',' + y(value)).join(' '))
const ticks = computed(() => {
  const n = Math.min(5, rows.value.length)
  return Array.from({ length: n }, (_, i) => Math.round(i * (rows.value.length - 1) / Math.max(1, n - 1)))
})
const compact = new Intl.NumberFormat('uk-UA', { notation: 'compact', maximumFractionDigits: 2 })
const dateLabel = (date: string) => date.slice(8) + '.' + date.slice(5, 7)
const clients = computed(() => props.report.clients)
const total = computed(() => clients.value.new_clients + clients.value.returning_clients)
const returned = computed(() => total.value ? Math.round(clients.value.returning_clients * 100 / total.value) : 0)
function choose(event: PointerEvent) {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width))
  selected.value = Math.round(ratio * (rows.value.length - 1))
}
</script>

<template>
  <div v-if="active || total" class="monthly-trends grid gap-3 xl:grid-cols-[minmax(0,1fr)_22rem] xl:gap-4">
    <BaseCard v-if="active" as="section" padding="sm">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="font-semibold">Динаміка за днями</h2>
        <div class="flex rounded-xl border border-ui p-1 text-xs">
          <button v-for="option in [false, true]" :key="String(option)" type="button"
            :aria-pressed="visits === option" class="min-h-8 rounded-lg px-3 text-ui-secondary"
            @click="visits = option; selected = null">{{ option ? 'Візити' : 'Дохід, грн' }}</button>
        </div>
      </div>
      <div class="plot" tabindex="0" role="slider" :aria-label="visits ? 'Візити за день' : 'Дохід за день'"
        aria-valuemin="1" :aria-valuemax="rows.length" :aria-valuenow="current + 1"
        :aria-valuetext="active.date + ' · ' + (visits ? active.completed_appointments : formatMoney(active.revenue))"
        @pointermove="choose" @pointerdown="choose"
        @keydown.left.prevent="selected = Math.max(0, current - 1)" @keydown.right.prevent="selected = Math.min(rows.length - 1, current + 1)"
        @keydown.home.prevent="selected = 0" @keydown.end.prevent="selected = rows.length - 1">
        <span v-for="i in [0, 1, 2, 3, 4]" :key="i" class="absolute w-full border-t border-ui" :style="{ bottom: i * 25 + '%' }">
          <span class="absolute right-full mr-2 -translate-y-1/2 whitespace-nowrap">{{ compact.format(i * ceiling / 4) }}</span>
        </span>
        <svg v-if="rows.length > 1" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" class="absolute inset-0 h-full w-full overflow-visible">
          <defs>
            <linearGradient id="monthly-fill" x2="0" y2="1">
              <stop stop-color="var(--bo-accent)" stop-opacity=".42" />
              <stop offset="1" stop-color="var(--bo-accent)" stop-opacity=".02" />
            </linearGradient>
          </defs>
          <polygon :points="'0,100 ' + line + ' 100,100'" fill="url(#monthly-fill)" />
          <polyline :points="line" fill="none" stroke="var(--bo-accent)" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
        </svg>
        <span class="absolute inset-y-0 border-l border-dashed border-ui" :style="{ left: x(current) + '%' }" />
        <span class="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ui bg-ui-accent"
          :style="{ left: x(current) + '%', top: y(values[current] ?? 0) + '%' }" />
        <span v-for="i in ticks" :key="i" class="absolute top-full mt-2 -translate-x-1/2" :style="{ left: x(i) + '%' }">{{ dateLabel(rows[i]!.date) }}</span>
      </div>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-ui-disabled p-3 text-xs tabular-nums sm:text-sm">
        <strong>{{ dateLabel(active.date) }}</strong>
        <span>Дохід <strong>{{ formatMoney(active.revenue) }}</strong></span>
        <span>Візити <strong>{{ active.completed_appointments }}</strong></span>
      </div>
    </BaseCard>
    <BaseCard v-if="total" as="section" padding="sm" class="flex flex-col justify-between gap-3">
      <h2 class="font-semibold">Нові та повторні клієнти</h2>
      <div class="relative mx-auto grid h-40 w-40 place-items-center">
        <div aria-hidden="true" class="ring absolute inset-0 rounded-full" :style="{ '--share': clients.returning_clients * 100 / total + '%' }" />
        <div class="text-center"><strong class="text-3xl">{{ returned }}%</strong><p class="text-xs text-ui-secondary">повторних</p></div>
      </div>
      <dl class="space-y-2 text-sm">
        <div class="flex justify-between"><dt><i class="bg-ui-accent" />Повторні</dt><dd>{{ clients.returning_clients }}</dd></div>
        <div class="flex justify-between"><dt><i style="background: var(--bo-info)" />Нові</dt><dd>{{ clients.new_clients }}</dd></div>
      </dl>
    </BaseCard>
  </div>
</template>

<style scoped>
button[aria-pressed="true"] { background: var(--bo-success-surface); color: var(--bo-text-primary); box-shadow: inset 0 0 0 1px var(--bo-accent); }
.plot { position: relative; margin: 1.5rem 1rem 2.5rem 3.5rem; height: 10rem; font-size: 11px; color: var(--bo-text-secondary); touch-action: pan-y; cursor: crosshair; user-select: none; }
.ring { background: conic-gradient(var(--bo-accent) var(--share), var(--bo-info) 0); mask: radial-gradient(circle, transparent 53%, black 54%); }
i { display: inline-block; width: 0.55rem; height: 0.55rem; margin-right: 0.5rem; border-radius: 50%; }
</style>
