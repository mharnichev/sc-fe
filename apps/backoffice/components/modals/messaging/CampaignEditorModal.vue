<script setup lang="ts">
import { ChatBubbleLeftRightIcon, CheckCircleIcon, ClockIcon, DocumentTextIcon, LinkIcon, PaperAirplaneIcon, PencilIcon, TagIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import { isNotificationType } from '~/utils/campaignAudience.mjs'
import type { CampaignPayload, CampaignStatus, CampaignType, MessagingCampaign, MessagingChannel } from '~/types/messaging'
import type { ModalEvents } from '../../../utils/modal-registry'

const props = defineProps<{ modelValue: boolean, campaign: MessagingCampaign, isNotifications: boolean }>()
const emit = defineEmits<ModalEvents<'messaging.campaign'>>()
const api = useBackofficeApi()
const {
  campaignTypes,
  variables,
  sampleClient,
  bookingActivityVariableNames,
  missingTemplateVariables,
  formatTemplateVariables,
} = useMessagingUi()
const { canCreateMessagingDrafts, canSendMessagingCampaigns } = useBackofficeAccess()
const { apiErrorMessage } = useBookingFormatting()
const toast = useBaseToastNotification()

type CampaignMessageEditor = {
  name: string
  type: CampaignType
  channel: MessagingChannel
  status: Extract<CampaignStatus, 'draft' | 'active' | 'paused'>
  message_body: string
  review_link: string
  lead_hours: number
  window_minutes: number
  location_key: string
}

const campaignEditorTypeOptions = computed(() => campaignTypes.filter(type => isNotificationType(type.value) === props.isNotifications).map(type => ({ value: type.value, label: type.label })))
const campaignEditorStatusOptions = [
  { value: 'draft', label: 'Чернетка' },
  { value: 'active', label: 'Активна' },
  { value: 'paused', label: 'На паузі' },
]

const metadataNumber = (campaign: MessagingCampaign, key: 'lead_hours' | 'window_minutes', fallback: number) => {
  const raw = campaign.metadata_json?.[key]
  const value = typeof raw === 'number' ? raw : Number(raw)
  return Number.isFinite(value) && value > 0 ? value : fallback
}

const metadataText = (campaign: MessagingCampaign | null | undefined, key: string) => {
  const value = campaign?.metadata_json?.[key]
  return typeof value === 'string' && value.trim() ? value : ''
}

const campaignMessageBody = (campaign?: MessagingCampaign | null) =>
  campaign?.message_body
  || metadataText(campaign, 'message_body')
  || metadataText(campaign, 'body')
  || ''

const campaignEditorSaving = ref(false)
const campaignEditor = reactive<CampaignMessageEditor>({
  name: props.campaign.name,
  type: props.campaign.type,
  channel: props.campaign.channel,
  status: props.campaign.status === 'active' || props.campaign.status === 'paused' ? props.campaign.status : 'draft',
  message_body: campaignMessageBody(props.campaign),
  review_link: props.campaign.review_link || '',
  lead_hours: metadataNumber(props.campaign, 'lead_hours', 24),
  window_minutes: metadataNumber(props.campaign, 'window_minutes', 60),
  location_key: props.campaign.location_key || '',
})

const campaignEditorRequiredMissingVariables = computed(() =>
  campaignEditor.type === 'booking_confirmation' && campaignEditor.channel === 'sms'
    ? missingTemplateVariables(campaignEditor.message_body, bookingActivityVariableNames)
    : [],
)

const saveCampaignEditor = async () => {
  if (campaignEditorSaving.value || !props.modelValue || !canCreateMessagingDrafts.value) return
  campaignEditorSaving.value = true
  try {
    const campaign = props.campaign
    const metadata: Record<string, unknown> = {
      ...(campaign.metadata_json || {}),
      message_body: campaignEditor.message_body,
      audience_rules: campaign.audience_rules || [{ type: 'all_clients' }],
    }
    if (campaignEditor.type === 'appointment_reminder') {
      metadata.lead_hours = Math.max(1, Number(campaignEditor.lead_hours) || 24)
      metadata.window_minutes = Math.max(1, Number(campaignEditor.window_minutes) || 60)
    }
    const payload: Partial<CampaignPayload> = {
      name: campaignEditor.name,
      type: campaignEditor.type,
      channel: campaignEditor.channel,
      status: campaignEditor.status,
      recipient: campaign.recipient,
      purpose: campaign.purpose || undefined,
      template_id: campaign.template_id || null,
      message_body: campaignEditor.message_body,
      audience_rules: campaign.audience_rules || [{ type: 'all_clients' }],
      review_link: campaignEditor.review_link || null,
      schedule_mode: 'automated',
      timezone: campaign.timezone || 'Europe/Kyiv',
      max_messages_per_minute: 20,
      quiet_hours_enabled: campaign.channel !== 'sms',
      duplicate_protection_days: campaign.channel === 'sms' ? 0 : 30,
      location_key: campaignEditor.location_key || null,
      metadata_json: metadata,
    }
    if (campaign.channel === 'sms') await api.updateSmsCampaign(campaign.id, payload)
    else await api.updateMessagingCampaign(campaign.id, payload)
    toast.success('Повідомлення кампанії оновлено.')
    emit('resolve', true)
  }
  catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося зберегти повідомлення.'))
  }
  finally {
    campaignEditorSaving.value = false
  }
}

const insertCampaignVariable = (variable: string) => {
  const separator = campaignEditor.message_body && !campaignEditor.message_body.endsWith(' ') ? ' ' : ''
  campaignEditor.message_body = `${campaignEditor.message_body}${separator}${variable}`
}
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    :close-disabled="campaignEditorSaving"
    max-width-class="max-w-5xl"
    @update:model-value="emit('update:modelValue', $event)"
    @after-leave="emit('after-leave')"
  >
    <template #head="{ close }">
      <div class="flex items-center justify-between gap-4">
        <div>
          <div class="flex flex-wrap items-center gap-3">
            <MessagingChannelBadge :channel="campaign.channel" />
          </div>
          <h2 class="mt-1 text-2xl font-semibold text-ui-primary">Редагувати повідомлення</h2>
        </div>
        <ModalCloseButton :disabled="campaignEditorSaving" @click="close" />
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
            <BaseInput v-model="campaignEditor.name" />
          </label>
          <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,180px)]">
            <label class="grid min-w-0 gap-2 text-sm">
              <span class="inline-flex items-center gap-2 font-medium text-ui-secondary">
                <TagIcon class="h-4 w-4 text-ui-accent" aria-hidden="true" />
                Тип
              </span>
              <BaseSelect v-model="campaignEditor.type" :options="campaignEditorTypeOptions" menu-class="z-[260]" />
            </label>
            <label class="grid min-w-0 gap-2 text-sm">
              <span class="inline-flex items-center gap-2 font-medium text-ui-secondary">
                <CheckCircleIcon class="h-4 w-4 text-ui-accent" aria-hidden="true" />
                Статус
              </span>
              <BaseSelect v-model="campaignEditor.status" :options="campaignEditorStatusOptions" :disabled="!canSendMessagingCampaigns" menu-class="z-[260]" />
            </label>
          </div>
          <div v-if="campaignEditor.type === 'appointment_reminder'" class="grid gap-4 md:grid-cols-2">
            <label class="grid gap-2 text-sm">
              <span class="inline-flex items-center gap-2 font-medium text-ui-secondary">
                <ClockIcon class="h-4 w-4 text-ui-accent" aria-hidden="true" />
                За скільки годин до запису
              </span>
              <BaseInput v-model.number="campaignEditor.lead_hours" min="1" type="number" />
            </label>
            <label class="grid gap-2 text-sm">
              <span class="inline-flex items-center gap-2 font-medium text-ui-secondary">
                <ClockIcon class="h-4 w-4 text-ui-accent" aria-hidden="true" />
                Вікно пошуку, хв
              </span>
              <BaseInput v-model.number="campaignEditor.window_minutes" min="1" type="number" />
            </label>
          </div>
          <label v-if="campaignEditor.channel === 'sms'" class="grid gap-2 text-sm">
            <span class="inline-flex items-center gap-2 font-medium text-ui-secondary">
              <TagIcon class="h-4 w-4 text-ui-accent" aria-hidden="true" />
              Location key
            </span>
            <BaseInput v-model="campaignEditor.location_key" />
          </label>
          <label class="grid gap-2 text-sm">
            <span class="inline-flex items-center gap-2 font-medium text-ui-secondary">
              <DocumentTextIcon class="h-4 w-4 text-ui-accent" aria-hidden="true" />
              Повідомлення
            </span>
            <BaseTextarea v-model="campaignEditor.message_body" class="min-h-44 leading-6" />
            <span class="text-xs text-ui-muted">{{ campaignEditor.message_body.length }} символів</span>
          </label>
          <BaseCard variant="subtle" padding="sm" class="rounded-2xl">
            <div class="flex items-center gap-2 text-sm font-medium text-ui-secondary">
              <TagIcon class="h-4 w-4 text-ui-accent" aria-hidden="true" />
              Доступні теги
            </div>
            <div class="mt-3 flex flex-wrap gap-2">
              <BaseButton
                v-for="variable in variables"
                :key="variable"
                type="button"
                variant="outline"
                size="sm"
                class="font-mono"
                @click="insertCampaignVariable(variable)"
              >
                {{ variable }}
              </BaseButton>
            </div>
          </BaseCard>
          <BaseCard
            v-if="campaignEditorRequiredMissingVariables.length"
            variant="subtle"
            padding="sm"
            class="rounded-2xl text-sm text-[var(--bo-danger-text)]"
          >
            Для підтвердження запису додайте:
            {{ formatTemplateVariables(campaignEditorRequiredMissingVariables) }}.
          </BaseCard>
          <label v-if="campaignEditor.type === 'post_visit_review_request'" class="grid gap-2 text-sm">
            <span class="inline-flex items-center gap-2 font-medium text-ui-secondary">
              <LinkIcon class="h-4 w-4 text-ui-accent" aria-hidden="true" />
              Review link
            </span>
            <BaseInput v-model="campaignEditor.review_link" placeholder="https://..." />
          </label>
          <div class="flex flex-wrap gap-3">
            <BaseButton
              variant="success"
              :loading="campaignEditorSaving"
              :disabled="campaignEditorSaving || !campaignEditor.name.trim() || !campaignEditor.message_body.trim() || campaignEditorRequiredMissingVariables.length > 0 || !canCreateMessagingDrafts"
              @click="saveCampaignEditor"
            >
              <CheckCircleIcon class="h-4 w-4" aria-hidden="true" />
              {{ campaignEditorSaving ? 'Збереження...' : 'Зберегти повідомлення' }}
            </BaseButton>
            <BaseButton variant="danger-outline" :disabled="campaignEditorSaving" @click="close">
              <XMarkIcon class="h-4 w-4" aria-hidden="true" />
              Скасувати
            </BaseButton>
          </div>
        </div>
        <div class="space-y-4">
          <BaseCard variant="subtle" padding="sm" class="flex items-center gap-2 text-sm font-medium text-ui-primary">
            <PaperAirplaneIcon v-if="campaignEditor.channel === 'telegram'" class="h-5 w-5 text-ui-accent" aria-hidden="true" />
            <ChatBubbleLeftRightIcon v-else class="h-5 w-5 text-ui-accent" aria-hidden="true" />
            Preview
          </BaseCard>
          <MessagingMessagePreview :body="campaignEditor.message_body" :sample="sampleClient" />
        </div>
      </div>
    </template>
  </BaseModal>
</template>
