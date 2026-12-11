<script setup lang="ts">
import type { LocalLocationHours } from '~/composables/useBackofficeApi'

const hours = defineModel<LocalLocationHours[]>({ required: true })
const weekdays = [
  { value: 1, label: 'Пн' },
  { value: 2, label: 'Вт' },
  { value: 3, label: 'Ср' },
  { value: 4, label: 'Чт' },
  { value: 5, label: 'Пт' },
  { value: 6, label: 'Сб' },
  { value: 7, label: 'Нд' },
]

const addHours = () => {
  hours.value = [...hours.value, { day_of_week: [], opens: '09:00', closes: '18:00' }]
}

const removeHours = (index: number) => {
  hours.value = hours.value.filter((_, itemIndex) => itemIndex !== index)
}

const toggleDay = (index: number, day: number) => {
  hours.value = hours.value.map((entry, itemIndex) => {
    if (itemIndex !== index) return entry
    const selectedDays = entry.day_of_week.includes(day)
      ? entry.day_of_week.filter(value => value !== day)
      : [...entry.day_of_week, day].sort((left, right) => left - right)
    return { ...entry, day_of_week: selectedDays }
  })
}

const setTime = (index: number, field: 'opens' | 'closes', value: string) => {
  hours.value = hours.value.map((entry, itemIndex) =>
    itemIndex === index ? { ...entry, [field]: value } : entry,
  )
}
</script>

<template>
  <div class="space-y-4">
    <fieldset
      v-for="(entry, index) in hours"
      :key="index"
      class="rounded-xl border border-ui-border p-3"
    >
      <legend class="px-1 text-sm font-medium text-ui-primary">Графік {{ index + 1 }}</legend>
      <div class="flex flex-wrap gap-1.5">
        <label
          v-for="day in weekdays"
          :key="day.value"
          class="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 text-sm focus-within:ring-2 focus-within:ring-ui-accent"
          :class="entry.day_of_week.includes(day.value) ? 'border-ui-accent bg-ui-accent/10 text-ui-primary' : 'border-ui-border text-ui-secondary'"
        >
          <input
            type="checkbox"
            class="sr-only"
            :checked="entry.day_of_week.includes(day.value)"
            :aria-label="`День роботи: ${day.label}`"
            @change="toggleDay(index, day.value)"
          >
          {{ day.label }}
        </label>
      </div>
      <div class="mt-3 flex flex-wrap items-end gap-3">
        <label class="space-y-1 text-xs text-ui-secondary">
          <span>Відкриття</span>
          <input
            type="time"
            :value="entry.opens"
            class="block min-h-11 rounded-lg border border-ui-border bg-ui-surface px-3 text-sm text-ui-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-accent"
            @input="setTime(index, 'opens', ($event.target as HTMLInputElement).value)"
          >
        </label>
        <label class="space-y-1 text-xs text-ui-secondary">
          <span>Закриття</span>
          <input
            type="time"
            :value="entry.closes"
            class="block min-h-11 rounded-lg border border-ui-border bg-ui-surface px-3 text-sm text-ui-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-accent"
            @input="setTime(index, 'closes', ($event.target as HTMLInputElement).value)"
          >
        </label>
        <BaseButton
          v-if="hours.length > 1"
          type="button"
          variant="secondary"
          size="sm"
          class="min-h-11"
          @click="removeHours(index)"
        >
          Видалити графік
        </BaseButton>
      </div>
    </fieldset>
    <BaseButton type="button" variant="secondary" size="sm" class="min-h-11" @click="addHours">
      Додати графік
    </BaseButton>
    <p class="text-xs leading-5 text-ui-muted">Для кожного рядка виберіть дні й однакові години роботи.</p>
  </div>
</template>
