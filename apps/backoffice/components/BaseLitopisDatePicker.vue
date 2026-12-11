<script setup lang="ts">
import { LitopisDatePicker, type LitopisDateValue } from '@litopis/vue'
import '@litopis/dom/styles/base.css'

const props = withDefaults(defineProps<{
  modelValue?: string | null
  label: string
  min?: string | null
  max?: string | null
}>(), {
  modelValue: '',
  min: null,
  max: null,
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const parseDateValue = (value: string | null | undefined): LitopisDateValue | null => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return null
  const [yearText, monthText, dayText] = value.split('-')
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  const checked = new Date(Date.UTC(year, month - 1, day))
  if (checked.getUTCFullYear() !== year || checked.getUTCMonth() + 1 !== month || checked.getUTCDate() !== day) return null
  return { day, month, year }
}

const toDateString = (value: LitopisDateValue) =>
  `${String(value.year).padStart(4, '0')}-${String(value.month).padStart(2, '0')}-${String(value.day).padStart(2, '0')}`

const dateValue = computed<LitopisDateValue | null>({
  get: () => parseDateValue(props.modelValue),
  set: (value) => emit('update:modelValue', value ? toDateString(value) : ''),
})

const minDate = computed(() => parseDateValue(props.min))
const maxDate = computed(() => parseDateValue(props.max))
</script>

<template>
  <LitopisDatePicker
    v-model="dateValue"
    class="w-full min-w-0"
    :label="label"
    :min="minDate || undefined"
    :max="maxDate || undefined"
    locale="uk-UA"
    :first-day-of-week="1"
    mode="popover"
    size="comfortable"
  />
</template>
