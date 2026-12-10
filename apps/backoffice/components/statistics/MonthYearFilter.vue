<script setup lang="ts">
const props = defineProps<{
  month: number
  year: number
  loading?: boolean
}>()

const emit = defineEmits<{
  (event: 'update:month', value: number): void
  (event: 'update:year', value: number): void
  (event: 'refresh'): void
}>()

const currentYear = new Date().getFullYear()
const currentMonth = new Date().getMonth() + 1
const appliedPeriod = computed(() => `${props.year}-${String(props.month).padStart(2, '0')}`)
const draftPeriod = ref(appliedPeriod.value)
const draftPeriodValid = computed(() => /^\d{4}-(0[1-9]|1[0-2])$/.test(draftPeriod.value))
const applyFilters = () => {
  if (!draftPeriodValid.value) return
  if (draftPeriod.value === appliedPeriod.value) {
    emit('refresh')
    return
  }
  const year = Number(draftPeriod.value.slice(0, 4))
  const month = Number(draftPeriod.value.slice(5, 7))
  emit('update:month', month)
  emit('update:year', year)
}
</script>

<template>
  <BaseFilterPanel
    padding="sm"
    :loading="loading"
    :active="month !== currentMonth || year !== currentYear"
    :show-clear="false"
    aria-label="Фільтр статистики за місяцем"
    mobile-title="Період статистики"
    mobile-trigger-label="Період"
    fields-class="!grid-cols-1"
    :apply-disabled="!draftPeriodValid"
    @open="draftPeriod = appliedPeriod"
    @apply="applyFilters"
  >
    <BaseCalendar v-model="draftPeriod" mode="month" label="Місяць" placeholder="Оберіть місяць"
      input-class="base-control px-4 py-2 text-sm" :min="`${currentYear - 4}-01`" :max="`${currentYear + 2}-12`" />
  </BaseFilterPanel>
</template>
