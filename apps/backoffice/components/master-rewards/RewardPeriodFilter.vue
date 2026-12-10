<script setup lang="ts">
import { CalendarDaysIcon } from '@heroicons/vue/24/outline'
import { rewardRange } from '~/utils/masterRewardsView'
const props = defineProps<{ from: string, to: string, disabled?: boolean, loading?: boolean, compact?: boolean, standard?: boolean }>()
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
    v-if="standard"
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
    <template #summary>
      <div class="grid grid-cols-2 gap-2 sm:flex">
        <BaseButton type="button" variant="neutral" :disabled="disabled || loading" @click="selectRange(rewardRange('week'))">Цей тиждень</BaseButton>
        <BaseButton type="button" variant="neutral" :disabled="disabled || loading" @click="selectRange(rewardRange('month'))">Цей місяць</BaseButton>
      </div>
    </template>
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

  <section v-else aria-label="Період продажів" :class="compact ? 'flex flex-wrap items-end gap-x-4 gap-y-2' : 'rounded-2xl border border-ui p-3 sm:p-4'">
    <p v-if="!compact" class="mb-3 flex items-center gap-2 text-sm font-semibold"><CalendarDaysIcon class="h-5 w-5" aria-hidden="true" />Період продажів</p>
    <div class="flex flex-wrap items-center gap-2">
      <BaseButton variant="neutral"  :size="compact ? 'sm' : 'lg'" :disabled="disabled" @click="emit('apply', rewardRange('week'))">Цей тиждень</BaseButton>
      <BaseButton variant="neutral"  :size="compact ? 'sm' : 'lg'" :disabled="disabled" @click="emit('apply', rewardRange('month'))">Цей місяць</BaseButton>
    </div>
    <form class="grid min-w-0 items-end gap-2 sm:grid-cols-[1fr_1fr_auto]" :class="!compact && 'mt-3'" @submit.prevent="valid && emit('apply', { from: fromDraft, to: toDraft })">
      <BaseInput v-model="fromDraft" type="date" label="Продажі з" :max="toDraft || undefined" :disabled="disabled" />
      <BaseInput v-model="toDraft" type="date" label="Продажі до" :min="fromDraft || undefined" :disabled="disabled" />
      <BaseButton type="submit" variant="primary"  :size="compact ? 'sm' : 'lg'" :disabled="disabled || !valid">Застосувати</BaseButton>
    </form>
    <p v-if="!compact" class="mt-2 text-xs text-ui-secondary">Дати продажів, часовий пояс Києва. Дату фактичної передачі показано окремо в історії.</p>
  </section>
</template>
