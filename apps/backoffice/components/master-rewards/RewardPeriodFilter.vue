<script setup lang="ts">
import { CalendarDaysIcon } from '@heroicons/vue/24/outline'
import type { RewardMaster } from '~/types/masterRewards'
import { rewardRange } from '~/utils/masterRewardsView'
const props = defineProps<{ from: string, to: string, masters?: RewardMaster[], masterId?: string, disabled?: boolean, loading?: boolean }>()
const emit = defineEmits<{ apply: [range: { from: string, to: string }, masterId: string] }>()
const masterDraft = ref(props.masterId || '')
const fromDraft = ref(props.from), toDraft = ref(props.to)
const selectRange = (range: { from: string, to: string }) => {
  fromDraft.value = range.from
  toDraft.value = range.to
}
const resetDraft = () => { selectRange(props); masterDraft.value = props.masterId || '' }
watch(() => [props.from, props.to, props.masterId], resetDraft)
const activeCount = computed(() => {
  const month = rewardRange('month')
  return Number(!!props.masterId) + Number(props.from !== month.from || props.to !== month.to)
})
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
    :show-clear="!!masters"
    :active-count="activeCount"
    @clear="selectRange(rewardRange('month')); masterDraft = ''"
    @open="resetDraft"
    @apply="valid && emit('apply', { from: fromDraft, to: toDraft }, masterDraft)"
  >
    <BaseFilterPeriod class="col-span-full" v-model:date-from="fromDraft" v-model:date-to="toDraft" include-week />
    <BaseInput v-model="fromDraft" type="date" label="Продажі з" :max="toDraft || undefined">
      <template #icon><CalendarDaysIcon class="h-4 w-4" aria-hidden="true" /></template>
    </BaseInput>
    <BaseInput v-model="toDraft" type="date" label="Продажі до" :min="fromDraft || undefined">
      <template #icon><CalendarDaysIcon class="h-4 w-4" aria-hidden="true" /></template>
    </BaseInput>
    <MasterSelect v-if="masters" v-model="masterDraft" :masters="masters" menu-class="z-[310]"
      label="Майстер для перегляду та передачі" all-label="Усі майстри" :disabled="disabled" />
    <template #after>
      <p class="text-xs text-ui-secondary">Дати продажів, часовий пояс Києва. Дату фактичної передачі показано окремо в історії.</p>
    </template>
  </BaseFilterPanel>

</template>
