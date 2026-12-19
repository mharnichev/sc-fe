<script setup lang="ts">
import { CalendarDaysIcon } from '@heroicons/vue/24/outline'
import { addDashboardDays, resolveDashboardPreset, type AdminDashboardPreset } from '~/utils/adminDashboard'
import { rewardRange } from '~/utils/masterRewardsView'

const props = defineProps<{
  dateFrom?: string
  dateTo?: string
  today?: string
  preset?: AdminDashboardPreset
  includeWeek?: boolean
  exclusiveDateTime?: boolean
}>()
const emit = defineEmits<{
  'update:dateFrom': [value: string]
  'update:dateTo': [value: string]
  'update:preset': [value: AdminDashboardPreset]
}>()
const today = props.today ?? useBookingFormatting().todayInput()
const presetOptions: Array<{ value: Exclude<AdminDashboardPreset, 'custom'>, label: string }> = [
  { value: 'today', label: 'Сьогодні' },
  { value: '7d', label: '7 днів' },
  { value: '30d', label: '30 днів' },
  { value: 'mtd', label: 'Від початку місяця' },
]

const choices = presetOptions.map(({ value, label }) => {
  const { dateFrom, dateTo } = resolveDashboardPreset(value, today)
  return {
    value, label,
    from: props.exclusiveDateTime ? dateFrom + 'T00:00' : dateFrom,
    to: props.exclusiveDateTime ? addDashboardDays(dateTo, 1) + 'T00:00' : dateTo,
  }
})
const week = props.includeWeek ? rewardRange('week', today) : null
// Several presets can coincide on the first, seventh or thirtieth of the month.
const active = computed(() => {
  if (props.preset) return props.preset
  const matches = choices.filter(item => item.from === props.dateFrom && item.to === props.dateTo)
  return matches.find(item => item.value === 'mtd')?.value ?? matches[0]?.value
    ?? (week && week.from === props.dateFrom && week.to === props.dateTo ? 'week' : undefined)
})
const select = (range: { from: string, to: string, value?: AdminDashboardPreset }) => {
  if (range.value) emit('update:preset', range.value)
  emit('update:dateFrom', range.from)
  emit('update:dateTo', range.to)
}
</script>

<template>
  <fieldset class="min-w-0 period">
    <legend class="base-field__label mb-1.5 inline-flex items-center gap-2 text-sm font-medium">
      <CalendarDaysIcon class="h-4 w-4" aria-hidden="true" />Період
    </legend>
    <div class="period-options" :class="{ extended: week || preset }">
      <BaseButton
        v-for="option in choices"
        :key="option.value"
        type="button"
        :variant="active === option.value ? 'primary' : 'neutral'"
        size="sm"
        class="period-option"
        :aria-pressed="active === option.value"
        @click="select(option)"
      >{{ option.label }}</BaseButton>
      <BaseButton v-if="week" type="button" size="sm" class="period-option"
        :variant="active === 'week' ? 'primary' : 'neutral'" :aria-pressed="active === 'week'"
        @click="select(week)">Цей тиждень</BaseButton>
      <BaseButton v-else-if="preset" type="button" size="sm" class="period-option"
        :variant="active === 'custom' ? 'primary' : 'neutral'" :aria-pressed="active === 'custom'"
        @click="emit('update:preset', 'custom')">Власний період</BaseButton>
    </div>
  </fieldset>
</template>

<style scoped>
.period { container-type: inline-size; }
.period-options {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: .375rem;
}
.period-options :deep(.period-option) {
  grid-column: span 2;
  min-height: 2.75rem;
  border-radius: .5rem;
  padding-inline: .375rem;
}
.period-options :deep(.period-option:nth-child(n+4)) { grid-column: span 6; }
.period-options.extended :deep(.period-option:nth-child(n+4)) { grid-column: span 3; }
@container (min-width: 33rem) {
  .period-options { display: flex; }
  .period-options :deep(.period-option) { flex: 1 0 auto; font-size: .875rem; }
}
</style>
