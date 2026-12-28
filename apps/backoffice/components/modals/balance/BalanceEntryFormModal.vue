<script setup lang="ts">
import type { ModalEvents, BalanceDraft } from '../../../utils/modal-registry'
import { ArrowDownRightIcon, ArrowUpRightIcon, BanknotesIcon, CheckIcon, DocumentTextIcon, XMarkIcon } from '@heroicons/vue/24/outline'

const props = defineProps<{ modelValue: boolean, draft: BalanceDraft }>()
const emit = defineEmits<ModalEvents<'balance.form'>>()
const { editingId, capital, isIncome, entryDate, description, amount, formError, saving, loading } = toRefs(props.draft)
const entryFormTitle = computed(() => editingId.value ? 'Редагування запису' : 'Новий запис')
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    @after-leave="emit('after-leave')"
    @update:model-value="emit('update:modelValue', $event)"
    :close-disabled="saving"
    :aria-label="entryFormTitle"
    max-width-class="max-w-lg"
    :close-on-backdrop="!saving"
    :close-on-escape="!saving"
  >
    <template #head="{ close }">
      <ModalHeading :disabled="saving" @close="close">{{ entryFormTitle }}</ModalHeading>
    </template>
    <template #body="{ close }">
      <form class="space-y-3" @submit.prevent="emit('resolve', true)">
        <fieldset class="flex flex-wrap gap-4" :disabled="saving">
          <legend class="mb-2 text-sm font-medium">Тип запису</legend>
          <BaseRadioButton :model-value="isIncome" @update:model-value="isIncome = $event === true" name="entry-kind" :value="false" >
            <span class="balance-expense inline-flex items-center gap-1.5 font-medium">
              <ArrowDownRightIcon class="h-4 w-4" aria-hidden="true" />
              Витрата
            </span>
          </BaseRadioButton>
          <BaseRadioButton :model-value="isIncome" @update:model-value="isIncome = $event === true" name="entry-kind" :value="true" >
            <span class="balance-income inline-flex items-center gap-1.5 font-medium">
              <ArrowUpRightIcon class="h-4 w-4" aria-hidden="true" />
              Дохід
            </span>
          </BaseRadioButton>
        </fieldset>
        <BaseCheckbox v-model="capital" :disabled="saving" :label="isIncome ? 'Внесок власника в капітал' : 'Повернення капіталу власнику'" />
        <p v-if="capital" class="text-sm text-ui-secondary">Змінює залишок грошей і вкладений капітал. Не впливає на виторг або прибуток.</p>
        <div class="grid gap-3">
          <BaseCalendar v-model="entryDate" label="Дата операції" min="2000-01-01" max="2099-12-31"
            input-class="base-control w-full py-2 pr-2 text-sm" required :disabled="saving" />
          <BaseTextarea v-model="description" label="Опис" :rows="3" required :disabled="saving">
            <template #icon><DocumentTextIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
          </BaseTextarea>
          <BaseInput v-model="amount" label="Сума, грн" inputmode="decimal" placeholder="0,00" required :disabled="saving">
            <template #icon><BanknotesIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
          </BaseInput>
        </div>
        <p v-if="formError" role="alert">{{ formError }}</p>
        <footer class="backoffice-modal-actions border-t border-ui pt-4">
          <BaseButton block variant="outline" :disabled="saving" @click="close">
            <XMarkIcon class="h-4 w-4" aria-hidden="true" /> Скасувати
          </BaseButton>
          <BaseButton block type="submit" variant="primary" :loading="saving" :disabled="loading">
            <CheckIcon class="h-4 w-4" aria-hidden="true" /> Зберегти
          </BaseButton>
        </footer>
      </form>
    </template>
  </BaseModal>
</template>

<style scoped>
.balance-income { color: var(--bo-success-text); }
.balance-expense { color: var(--bo-danger-text); }
</style>
