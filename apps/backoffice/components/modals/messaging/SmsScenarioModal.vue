<script setup lang="ts">
import { CheckCircleIcon, ClockIcon, DocumentTextIcon, MapPinIcon, PencilIcon, PhoneIcon, TagIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import { scenarioBody, scenarioMetaNumber, type SmsScenarioDefinition } from '~/components/messaging/smsScenario'
import type { AudienceRule, CampaignPayload, CampaignStatus, CampaignType, MessagingCampaign } from '~/types/messaging'
import type { ModalEvents } from '../../../utils/modal-registry'

const props = defineProps<{ modelValue: boolean, definition: SmsScenarioDefinition, campaign: MessagingCampaign | null }>()
const emit = defineEmits<ModalEvents<'messaging.sms'>>()
const api = useBackofficeApi()
const {
  sampleClient,
  bookingActivityVariableNames,
  missingTemplateVariables,
  formatTemplateVariables,
} = useMessagingUi()
const { canCreateMessagingDrafts, canSendMessagingCampaigns } = useBackofficeAccess()
const { apiErrorMessage } = useBookingFormatting()
const toast = useBaseToastNotification()
const saving = ref(false)

const editorStatusOptions = [
  { value: 'draft', label: 'Чернетка' },
  { value: 'active', label: 'Активна' },
  { value: 'paused', label: 'На паузі' },
]
const smsTypeOptions = [
  { value: 'booking_confirmation', label: 'Підтвердження запису' },
  { value: 'appointment_reminder', label: 'Нагадування про запис' },
  { value: 'post_visit_review_request', label: 'Запит відгуку після візиту' },
]

const { definition, campaign } = props
const form = reactive<{
  name: string
  type: CampaignType
  status: Extract<CampaignStatus, 'draft' | 'active' | 'paused'>
  message_body: string
  location_key: string
  lead_hours: number
  window_minutes: number
}>({
  name: campaign?.name || definition.name,
  type: campaign?.type || definition.type,
  status: campaign?.status === 'draft' || campaign?.status === 'paused' ? campaign.status : 'active',
  message_body: scenarioBody(definition, campaign),
  location_key: campaign?.location_key || definition.locationKey,
  lead_hours: scenarioMetaNumber(campaign, 'lead_hours', Number(definition.metadata.lead_hours || 2)),
  window_minutes: scenarioMetaNumber(campaign, 'window_minutes', Number(definition.metadata.window_minutes || 30)),
})

const requiredMissingVariables = computed(() =>
  definition.key === 'booking_confirmation'
    ? missingTemplateVariables(form.message_body, bookingActivityVariableNames)
    : [],
)

const buildPayload = (): CampaignPayload => {
  const existingMetadata = campaign?.metadata_json || {}
  const metadata: Record<string, unknown> = {
    ...existingMetadata,
    ...definition.metadata,
    message_body: form.message_body,
    audience_rules: campaign?.audience_rules || [{ type: 'all_clients' }],
  }
  if (definition.key === 'two_hour_reminder') {
    metadata.lead_hours = Math.max(1, Number(form.lead_hours) || 2)
    metadata.window_minutes = Math.max(1, Number(form.window_minutes) || 30)
  }

  return {
    name: form.name,
    type: form.type,
    channel: 'sms',
    status: form.status,
    recipient: definition.recipient,
    template_id: campaign?.template_id || null,
    message_body: form.message_body,
    audience_rules: campaign?.audience_rules || [{ type: 'all_clients' } as AudienceRule],
    schedule_mode: 'automated',
    timezone: campaign?.timezone || 'Europe/Kyiv',
    max_messages_per_minute: 20,
    quiet_hours_enabled: false,
    duplicate_protection_days: 0,
    location_key: form.location_key,
    metadata_json: metadata,
  }
}

const saveScenario = async () => {
  if (saving.value || !props.modelValue || !canCreateMessagingDrafts.value) return
  saving.value = true
  try {
    const payload = buildPayload()
    if (campaign) {
      await api.updateSmsCampaign(campaign.id, payload)
      toast.success('SMS сценарій оновлено.')
    }
    else {
      await api.createSmsCampaign(payload)
      toast.success('SMS сценарій створено.')
    }
    emit('resolve', true)
  }
  catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося зберегти SMS сценарій.'))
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
    max-width-class="max-w-5xl"
    @update:model-value="emit('update:modelValue', $event)"
    @after-leave="emit('after-leave')"
  >
    <template #head="{ close }">
      <div class="flex items-center justify-between gap-4">
        <div>
          <p class="text-sm uppercase tracking-[0.24em] text-ui-accent">SMS</p>
          <h2 class="mt-1 text-2xl font-semibold text-ui-primary">{{ campaign ? 'Редагувати сценарій' : 'Створити сценарій' }}</h2>
        </div>
        <ModalCloseButton :disabled="saving" @click="close" />
      </div>
    </template>
    <template #body="{ close }">
      <div class="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div class="space-y-5">
          <label class="grid gap-2 text-sm">
            <span class="inline-flex items-center gap-2 font-medium text-ui-secondary">
              <PencilIcon class="h-4 w-4 text-ui-accent" aria-hidden="true" />
              Назва
            </span>
            <BaseInput v-model="form.name" class="rounded-2xl border border-ui px-4 py-3" />
          </label>
          <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,180px)]">
            <label class="grid gap-2 text-sm">
              <span class="inline-flex items-center gap-2 font-medium text-ui-secondary">
                <TagIcon class="h-4 w-4 text-ui-accent" aria-hidden="true" />
                Тип
              </span>
              <BaseSelect v-model="form.type" :options="smsTypeOptions" menu-class="z-[260]" />
            </label>
            <label class="grid gap-2 text-sm">
              <span class="inline-flex items-center gap-2 font-medium text-ui-secondary">
                <CheckCircleIcon class="h-4 w-4 text-ui-accent" aria-hidden="true" />
                Статус
              </span>
              <BaseSelect v-model="form.status" :options="editorStatusOptions" :disabled="!canSendMessagingCampaigns" menu-class="z-[260]" />
            </label>
            <label class="grid gap-2 text-sm lg:col-span-2">
              <span class="inline-flex items-center gap-2 font-medium text-ui-secondary">
                <MapPinIcon class="h-4 w-4 text-ui-accent" aria-hidden="true" />
                Location key
              </span>
              <BaseInput v-model="form.location_key" class="rounded-2xl border border-ui px-4 py-3" />
            </label>
          </div>
          <div v-if="definition.key === 'two_hour_reminder'" class="grid gap-4 md:grid-cols-2">
            <label class="grid gap-2 text-sm">
              <span class="inline-flex items-center gap-2 font-medium text-ui-secondary">
                <ClockIcon class="h-4 w-4 text-ui-accent" aria-hidden="true" />
                За скільки годин до запису
              </span>
              <BaseInput v-model.number="form.lead_hours" min="1" type="number" class="rounded-2xl border border-ui px-4 py-3" />
            </label>
            <label class="grid gap-2 text-sm">
              <span class="inline-flex items-center gap-2 font-medium text-ui-secondary">
                <ClockIcon class="h-4 w-4 text-ui-accent" aria-hidden="true" />
                Вікно пошуку, хв
              </span>
              <BaseInput v-model.number="form.window_minutes" min="1" type="number" class="rounded-2xl border border-ui px-4 py-3" />
            </label>
          </div>
          <label class="grid gap-2 text-sm">
            <span class="inline-flex items-center gap-2 font-medium text-ui-secondary">
              <DocumentTextIcon class="h-4 w-4 text-ui-accent" aria-hidden="true" />
              Текст SMS
            </span>
            <BaseTextarea v-model="form.message_body" class="min-h-44 rounded-2xl border border-ui px-4 py-3 leading-6" />
            <span class="text-xs text-ui-muted">{{ form.message_body.length }} символів</span>
          </label>
          <div class="rounded-2xl bg-ui-subtle p-4 text-sm leading-6 text-ui-secondary">
            Доступні SMS змінні: <span class="font-medium text-ui-primary">{master_name}</span>,
            <span class="font-medium text-ui-primary">{customer_name}</span>,
            <span class="font-medium text-ui-primary">{appointment_date}</span>,
            <span class="font-medium text-ui-primary">{appointment_time}</span>,
            <span class="font-medium text-ui-primary">{appointment_end_time}</span>,
            <span class="font-medium text-ui-primary">{barbershop_name}</span>,
            <span class="font-medium text-ui-primary">{manage_url}</span>,
            <span class="font-medium text-ui-primary">{cancel_url}</span>,
            <span class="font-medium text-ui-primary" v-text="'{{review_link}}'" />.
          </div>
          <div v-if="requiredMissingVariables.length" class="rounded-2xl bg-[var(--bo-danger-surface)] p-4 text-sm text-[var(--bo-danger-text)]">
            Для підтвердження запису додайте обовʼязкові змінні:
            {{ formatTemplateVariables(requiredMissingVariables) }}.
          </div>
          <div class="flex flex-wrap gap-3">
            <BaseButton
              variant="success"
              :disabled="saving || !form.name.trim() || !form.message_body.trim() || requiredMissingVariables.length > 0 || !canCreateMessagingDrafts"
              @click="saveScenario"
            >
              <CheckCircleIcon class="h-4 w-4" aria-hidden="true" />
              {{ saving ? 'Збереження...' : 'Зберегти сценарій' }}
            </BaseButton>
            <BaseButton variant="danger-outline" :disabled="saving" @click="close">
              <XMarkIcon class="h-4 w-4" aria-hidden="true" />
              Скасувати
            </BaseButton>
          </div>
        </div>
        <div class="space-y-4">
          <div class="flex items-center gap-2 rounded-[0.625rem] border border-ui bg-ui-subtle p-4 text-sm font-medium text-ui-primary">
            <PhoneIcon class="h-5 w-5 text-ui-accent" aria-hidden="true" />
            SMS preview
          </div>
          <MessagingMessagePreview :body="form.message_body" :sample="sampleClient" />
        </div>
      </div>
    </template>
  </BaseModal>
</template>
