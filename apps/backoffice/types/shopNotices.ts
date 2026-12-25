export type ShopNoticeKind = 'created' | 'dispatched' | 'paid' | 'receipt' | 'pickup' | 'cancelled' | 'refunded' | 'feedback_received' | 'feedback_answer'
export type ShopNoticeLocale = 'uk' | 'en'
export interface ShopNoticeDraft { body: string; unit_cost_uah?: number }
export interface ShopNoticePreview {
  sample: string
  encoding: 'UCS-2' | 'GSM-7'
  segments: number
  units: number
  cost_uah: number | null
}
export interface ShopNoticeTemplate {
  kind: ShopNoticeKind
  locale: ShopNoticeLocale
  version: number
  body: string
  required: string[]
  preview: ShopNoticePreview
}

export const validateShopNoticeBody = (body: string, required: string[]) => {
  if (!body.trim() || body.length > 480) return 'Текст має містити від 1 до 480 символів.'
  if (/https?:\/\/|www\.|[\x00-\x09\x0b-\x1f]/i.test(body)) return 'Посилання дозволені лише через обов’язкові змінні; службові символи заборонені.'
  const tokens = body.match(/\{[^{}]*\}/g) || []
  if (/[{}]/.test(body.replace(/\{[^{}]*\}/g, ''))) return 'Використовуйте змінні лише в одинарних фігурних дужках.'
  if (tokens.some(token => !required.includes(token.slice(1, -1)))) return 'Текст містить недозволену змінну.'
  if (required.some(name => tokens.filter(token => token === `{${name}}`).length !== 1)) return 'Кожна обов’язкова змінна має бути вказана рівно один раз.'
  return ''
}
