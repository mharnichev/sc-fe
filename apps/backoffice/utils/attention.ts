import { attentionLabels, type AttentionEvent, type AttentionPage, type AttentionRole } from '~/types/attention'

export function attentionRole(user: { is_active: boolean, is_superuser: boolean, role?: string | null, master_id?: number | null } | null): AttentionRole | null {
  if (!user?.is_active) return null
  if (user.is_superuser) return 'admin'
  if (user.role === 'admin') return null // Admin attention requires backend superuser permission.
  return user.master_id != null || user.role === 'barber' || user.role === 'master' ? 'master' : null
}

const targetKinds: Record<AttentionEvent['target'], readonly string[]> = {
  order: Object.keys(attentionLabels).filter(kind => !['feedback', 'master_verified'].includes(kind) && !kind.startsWith('booking_')),
  feedback: ['feedback'], master: ['master_verified'], booking: ['booking_confirmed', 'booking_rescheduled', 'booking_cancelled'],
}
const positiveId = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0
export function parseAttentionPage(value: unknown, role: AttentionRole): AttentionPage {
  const page = value as AttentionPage
  if (!page || !Array.isArray(page.items) || !(page.next_before === null || positiveId(page.next_before))) throw new Error('Invalid attention response')
  const items = page.items.filter(item => item && positiveId(item.id) && positiveId(item.entity_id)
    && typeof item.unread === 'boolean' && typeof item.created_at === 'string' && Number.isFinite(Date.parse(item.created_at))
    && targetKinds[item.target]?.includes(item.kind)
    && (role === 'master' ? item.target === 'booking' : item.target !== 'booking'))
  return { items: items.map(item => ({
    id: item.id, kind: item.kind, target: item.target, entity_id: item.entity_id,
    created_at: item.created_at, unread: item.unread, read_at: typeof item.read_at === 'string' ? item.read_at : null,
    ...(role === 'admin' && ['normal', 'high', 'critical'].includes(item.priority ?? '') ? { priority: item.priority } : {}),
    ...(role === 'admin' && ['new', 'in_work', 'resolved'].includes(item.state ?? '') ? { state: item.state } : {}),
  })), next_before: page.next_before }
}

export function attentionTone(item: Pick<AttentionEvent, 'kind' | 'priority'>): 'info' | 'success' | 'warning' | 'danger' {
  if (['order_paid', 'master_verified', 'booking_confirmed'].includes(item.kind)) return 'success'
  if (['order_cancelled', 'booking_cancelled', 'payment_without_sale', 'refund_stale', 'payment_resolution_pending', 'financial_exception', 'fiscal_unknown'].includes(item.kind)) return 'danger'
  if (['order_created', 'feedback', 'overdue', 'fiscal_stale', 'payment_stale', 'tracking_stale', 'np_return_pending', 'delivery_attention', 'booking_rescheduled'].includes(item.kind)) return 'warning'
  return item.priority === 'critical' ? 'danger' : item.priority === 'high' ? 'warning' : 'info'
}
