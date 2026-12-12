<script setup lang="ts">
import { CheckCircleIcon } from '@heroicons/vue/24/outline'
import type { MessageTemplate, MessageTemplatePayload } from '~/types/messaging'
import type { ModalEvents } from '../../../utils/modal-registry'

const props = defineProps<{ modelValue: boolean, template?: MessageTemplate }>()
const emit = defineEmits<ModalEvents<'messaging.template'>>()
const api = useBackofficeApi()
const { apiErrorMessage } = useBookingFormatting()
const toast = useBaseToastNotification()
const saving = ref(false)
const { canCreateMessagingDrafts } = useBackofficeAccess()

const template = props.template
const templateForm = ref<MessageTemplatePayload>(template ? {
  name: template.name,
  campaign_type: template.campaign_type,
  channel: template.channel,
  language: template.language,
  message_body: template.message_body,
  variables: [...(template.variables || [])],
  is_active: template.is_active,
  is_default: template.is_default,
} : {
  name: '',
  campaign_type: 'manual',
  channel: 'telegram',
  language: 'uk',
  message_body: '',
  variables: [],
  is_active: true,
  is_default: false,
})

const saveTemplate = async () => {
  if (!props.modelValue || saving.value || !canCreateMessagingDrafts.value) return
  saving.value = true
  try {
    if (template) await api.updateMessageTemplate(template.id, templateForm.value)
    else await api.createMessageTemplate(templateForm.value)
    emit('resolve', true)
  }
  catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося зберегти шаблон.'))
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
    max-width-class="max-w-6xl"
    @update:model-value="emit('update:modelValue', $event)"
    @after-leave="emit('after-leave')"
  >
    <template #head="{ close }">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p class="text-sm uppercase tracking-[0.25em] text-ui-accent">Шаблон</p>
          <h2 class="mt-2 text-2xl font-semibold text-ui-primary">{{ template ? 'Редагувати шаблон' : 'Новий шаблон' }}</h2>
        </div>
        <ModalCloseButton :disabled="saving" @click="close" />
      </div>
    </template>
    <template #body>
      <MessagingMessageTemplateEditor v-model="templateForm" />
      <div class="backoffice-modal-actions mt-6 border-t border-ui pt-5">
        <BaseButton variant="primary" :disabled="saving || !canCreateMessagingDrafts || !templateForm.name || !templateForm.message_body" @click="saveTemplate">
          <CheckCircleIcon v-if="!saving" class="h-4 w-4" aria-hidden="true" />
          {{ saving ? 'Збереження...' : 'Зберегти' }}
        </BaseButton>
      </div>
    </template>
  </BaseModal>
</template>
