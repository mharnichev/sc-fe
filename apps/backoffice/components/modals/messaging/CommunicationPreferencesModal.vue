<script setup lang="ts">
import { CheckCircleIcon } from '@heroicons/vue/24/outline'
import type { CustomerCommunicationProfile } from '~/types/messaging'
import type { ModalEvents } from '../../../utils/modal-registry'

const props = defineProps<{ modelValue: boolean, customerId: number | string, draft: Partial<CustomerCommunicationProfile> }>()
const emit = defineEmits<ModalEvents<'messaging.preferences'>>()
const api = useBackofficeApi()
const { apiErrorMessage } = useBookingFormatting()
const toast = useBaseToastNotification()
const saving = ref(false)
const preferences = props.draft

const savePreferences = async () => {
  if (!props.modelValue || saving.value) return
  saving.value = true
  try {
    await api.updateCustomerCommunication(props.customerId, preferences)
    toast.success('Комунікаційні налаштування оновлено.')
    emit('resolve', true)
  }
  catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося зберегти налаштування.'))
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    :close-disabled="saving"
    max-width-class="max-w-lg"
    @update:model-value="emit('update:modelValue', $event)"
    @after-leave="emit('after-leave')"
  >
    <template #head="{ close }">
      <div class="flex items-center justify-between gap-4">
        <h2 class="text-2xl font-semibold text-ui-primary">Налаштування комунікацій</h2>
        <ModalCloseButton :disabled="saving" @click="close" />
      </div>
    </template>
    <template #body>
      <div class="space-y-4">
        <label class="inline-flex items-center gap-2 text-sm"><BaseCheckbox v-model="preferences.marketing_consent" /> Є маркетингова згода</label>
        <BaseToggle v-model="preferences.opt_out" label="Opt-out" />
        <label class="grid gap-2 text-sm">
          <span class="font-medium text-ui-secondary">Мова</span>
          <BaseSelect native v-model="preferences.preferred_language" class="rounded-2xl border border-ui px-4 py-3">
            <option value="uk">Українська</option>
            <option value="en">English</option>
          </BaseSelect>
        </label>
        <div class="backoffice-modal-actions">
          <BaseButton variant="primary" :disabled="saving" @click="savePreferences">
            <CheckCircleIcon v-if="!saving" class="h-4 w-4" aria-hidden="true" />
            Зберегти
          </BaseButton>
        </div>
      </div>
    </template>
  </BaseModal>
</template>
