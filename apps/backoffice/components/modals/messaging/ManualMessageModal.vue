<script setup lang="ts">
import { PaperAirplaneIcon } from '@heroicons/vue/24/outline'
import type { ModalEvents } from '../../../utils/modal-registry'

const props = defineProps<{ modelValue: boolean, customerId: number | string, draft: { message: string } }>()
const emit = defineEmits<ModalEvents<'messaging.manual'>>()
const api = useBackofficeApi()
const { apiErrorMessage } = useBookingFormatting()
const toast = useBaseToastNotification()
const saving = ref(false)
const { canCreateMessagingDrafts } = useBackofficeAccess()
const draft = props.draft

const sendMessage = async () => {
  if (!props.modelValue || saving.value || !canCreateMessagingDrafts.value || !draft.message.trim()) return
  saving.value = true
  try {
    await api.sendCustomerManualMessage(props.customerId, draft.message)
    toast.success('Повідомлення поставлено в чергу.')
    emit('resolve', true)
  }
  catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося надіслати повідомлення.'))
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
        <h2 class="text-2xl font-semibold text-ui-primary">Ручне повідомлення</h2>
        <ModalCloseButton :disabled="saving" @click="close" />
      </div>
    </template>
    <template #body>
      <BaseTextarea v-model="draft.message" :disabled="saving" class="min-h-40 w-full rounded-2xl border border-ui px-4 py-3 text-sm" placeholder="Текст Telegram повідомлення" />
      <div class="backoffice-modal-actions mt-4">
        <BaseButton variant="primary" :disabled="saving || !canCreateMessagingDrafts || !draft.message.trim()" @click="sendMessage">
          <PaperAirplaneIcon v-if="!saving" class="h-4 w-4" aria-hidden="true" />
          {{ saving ? 'Відправляємо...' : 'Надіслати' }}
        </BaseButton>
      </div>
    </template>
  </BaseModal>
</template>
