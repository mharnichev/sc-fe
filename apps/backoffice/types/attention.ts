export type AttentionRole = 'admin' | 'master'
export type AttentionFilter = 'new' | 'viewed' | 'all'
export type AttentionState = 'new' | 'in_work' | 'resolved'
export const attentionLabels = {
  order_created: 'Нове замовлення з сайту', order_paid: 'Оплачене замовлення', order_cancelled: 'Замовлення скасовано',
  feedback: 'Нове звернення клієнта', master_verified: 'Підтверджена заявка майстра', overdue: 'Замовлення потребує обробки',
  payment_without_sale: 'Оплата потребує перевірки', refund_stale: 'Повернення коштів потребує перевірки',
  payment_resolution_pending: 'Невирішена оплата', financial_exception: 'Фінансова операція потребує уваги',
  fiscal_unknown: 'Невідомий стан чека', fiscal_stale: 'Чек потребує перевірки', payment_stale: 'Оплата потребує уваги',
  tracking_stale: 'Доставка потребує перевірки', np_return_pending: 'Повернення відправлення', delivery_attention: 'Доставка потребує уваги',
  booking_confirmed: 'Нове підтверджене бронювання', booking_rescheduled: 'Ваше бронювання перенесено', booking_cancelled: 'Ваше бронювання скасовано',
} as const
export type AttentionKind = keyof typeof attentionLabels
export interface AttentionEvent {
  id: number
  kind: AttentionKind
  target: 'order' | 'feedback' | 'master' | 'booking'
  entity_id: number
  created_at: string
  unread: boolean
  read_at: string | null
  priority?: 'normal' | 'high' | 'critical'
  state?: AttentionState
}
export interface AttentionPage { items: AttentionEvent[], next_before: number | null }

export interface AttentionFeedback {
  id: number
  name: string
  email: string | null
  phone: string | null
  topic: string
  text: string
  order_id: number | null
  reply: string | null
  deliveries: { purpose: 'inbox' | 'ack' | 'reply', status: 'queued' | 'sending' | 'sent' | 'failed' | 'uncertain', attempts: number }[]
}
