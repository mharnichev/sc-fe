<script setup lang="ts">
import type { AudienceRule, RecipientPreview } from '~/types/messaging'
import type { ModalEvents } from '../../../utils/modal-registry'

const props = defineProps<{ modelValue: boolean, rules: AudienceRule[] }>()
const emit = defineEmits<ModalEvents<'messaging.recipients'>>()
const api = useBackofficeApi()
const recipientLoading = ref(true)
const recipientError = ref('')
const recipients = ref<RecipientPreview[]>([])

onMounted(async () => {
  try {
    recipients.value = await api.previewMessagingRecipients(props.rules, 50)
  }
  catch {
    recipientError.value = 'Не вдалося завантажити список отримувачів.'
  }
  finally {
    recipientLoading.value = false
  }
})
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    max-width-class="max-w-5xl"
    @update:model-value="emit('update:modelValue', $event)"
    @after-leave="emit('after-leave')"
  >
    <template #head="{ close }">
      <ModalHeading @close="close">
        Попередній список отримувачів
      </ModalHeading>
    </template>
    <template #body>
      <MessagingRecipientPreviewTable :recipients="recipients" :pending="recipientLoading" :error="recipientError" />
    </template>
  </BaseModal>
</template>
