<script setup lang="ts">
import { CalendarDaysIcon } from '@heroicons/vue/24/outline'
const props = defineProps<{ from: string, to: string, disabled?: boolean, loading?: boolean }>()
const emit = defineEmits<{ apply: [range: { from: string, to: string }] }>()
const fromDraft = ref(props.from), toDraft = ref(props.to)
const selectRange = (range: { from: string, to: string }) => {
  fromDraft.value = range.from
  toDraft.value = range.to
}
const resetDraft = () => selectRange(props)
watch(() => [props.from, props.to], resetDraft)
const valid = computed(() => /^\d{4}-\d{2}-\d{2}$/.test(fromDraft.value) && /^\d{4}-\d{2}-\d{2}$/.test(toDraft.value) && fromDraft.value <= toDraft.value)
</script>
<template>
  <BaseFilterPanel
    aria-label="Період продажів"
    mobile-title="Період продажів"
    fields-class="filter-columns-fluid"
    :loading="loading"
    :disabled="disabled"
    :apply-disabled="!valid"
    :show-clear="false"
    @open="resetDraft"
    @apply="valid && emit('apply', { from: fromDraft, to: toDraft })"
  >
    <BaseFilterPeriod class="col-span-full" v-model:date-from="fromDraft" v-model:date-to="toDraft" include-week />
    <BaseInput v-model="fromDraft" type="date" label="Продажі з" :max="toDraft || undefined">
      <template #icon><CalendarDaysIcon class="h-4 w-4" aria-hidden="true" /></template>
    </BaseInput>
    <BaseInput v-model="toDraft" type="date" label="Продажі до" :min="fromDraft || undefined">
      <template #icon><CalendarDaysIcon class="h-4 w-4" aria-hidden="true" /></template>
    </BaseInput>
    <template #after>
      <p class="text-xs text-ui-secondary">Дати продажів, часовий пояс Києва. Дату фактичної передачі показано окремо в історії.</p>
    </template>
  </BaseFilterPanel>

</template>
