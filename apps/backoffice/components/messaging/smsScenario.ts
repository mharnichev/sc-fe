import type { Component } from 'vue'
import type { CampaignRecipient, CampaignType, MessagingCampaign } from '~/types/messaging'

type SmsScenarioKey = 'booking_confirmation' | 'two_hour_reminder' | 'review_request'

export interface SmsScenarioDefinition {
  key: SmsScenarioKey
  name: string
  type: CampaignType
  locationKey: string
  trigger: string
  recipient: CampaignRecipient
  defaultBody: string
  metadata: Record<string, unknown>
  icon: Component
  toneClass: string
}

export const scenarioBody = (definition: SmsScenarioDefinition, campaign: MessagingCampaign | null) =>
  campaign?.message_body || definition.defaultBody

export const scenarioMetaNumber = (campaign: MessagingCampaign | null, key: 'lead_hours' | 'window_minutes', fallback: number) => {
  const raw = campaign?.metadata_json?.[key]
  const value = typeof raw === 'number' ? raw : Number(raw)
  return Number.isFinite(value) && value > 0 ? value : fallback
}
