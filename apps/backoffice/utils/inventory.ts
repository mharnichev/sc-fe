import type { InventoryDocumentStatus, InventoryMovementType, InventoryReceiptItemCreate, ProcurementStatus } from '~/types/inventory'

const documentStatusLabels: Record<string, string> = {
  draft: 'Чернетка',
  posted: 'Проведено',
}

const movementLabels: Record<string, string> = {
  opening_balance: 'Початковий залишок',
  receipt: 'Надходження',
  customer_return: 'Повернення від клієнта',
  write_off: 'Списання',
  order_reservation: 'Резервування для замовлення',
  order_release: 'Зняття резерву',
  order_fulfillment: 'Відвантаження замовлення',
  inventory_adjustment: 'Коригування інвентаризації',
}

const procurementLabels: Record<string, string> = {
  not_required: 'Не потрібно',
  to_order: 'Потрібно замовити',
  ordered: 'Замовлено',
  received: 'Отримано',
}

export const inventoryDocumentStatusLabel = (status: InventoryDocumentStatus | null | undefined) =>
  documentStatusLabels[status || ''] || status || '—'

export const inventoryMovementLabel = (movementType: InventoryMovementType | null | undefined) =>
  movementLabels[movementType || ''] || movementType || '—'

export const procurementStatusLabel = (status: ProcurementStatus | null | undefined) =>
  procurementLabels[status || ''] || status || '—'

export const normalizeInventoryBarcode = (value: string | null | undefined) =>
  value || ''

export const isValidSupplierPurchaseUnitCost = (value: string) => {
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(value)) return false
  const [whole = '0', fraction = ''] = value.replace(',', '.').split('.')
  const normalizedWhole = whole.replace(/^0+(?=\d)/, '')
  const normalizedFraction = fraction.padEnd(2, '0')
  const positive = normalizedWhole !== '0' || normalizedFraction !== '00'
  const withinRange = normalizedWhole.length < 8
    || normalizedWhole.length === 8 && normalizedWhole <= '49999999'
  return positive && withinRange
}

export const shouldSuppressBarcodeSubmission = (
  barcode: string,
  lastBarcode: string,
  now: number,
  lastSubmittedAt: number,
  duplicateWindowMs: number,
) => normalizeInventoryBarcode(barcode) === normalizeInventoryBarcode(lastBarcode)
  && now - lastSubmittedAt < duplicateWindowMs

export const repeatedReceiptScanQuantity = (
  currentBarcode: string | null | undefined,
  scannedBarcode: string,
  currentQuantity: number | null | undefined,
) => normalizeInventoryBarcode(currentBarcode) === normalizeInventoryBarcode(scannedBarcode)
  ? Math.max(1, Number(currentQuantity || 0) + 1)
  : null

const formatDetail = (detail: unknown): string | null => {
  if (typeof detail === 'string' && detail.trim()) return detail.trim()
  if (!Array.isArray(detail)) return null

  const messages = detail.map((item) => {
    if (typeof item === 'string') return item
    if (!item || typeof item !== 'object') return null
    const value = item as { msg?: unknown, loc?: unknown }
    const message = typeof value.msg === 'string' ? value.msg : null
    if (!message) return null
    const location = Array.isArray(value.loc)
      ? value.loc.filter((part): part is string | number => typeof part === 'string' || typeof part === 'number').join('.')
      : ''
    return location ? `${location}: ${message}` : message
  }).filter((item): item is string => Boolean(item))

  return messages.length ? messages.join('; ') : null
}

export const inventoryApiErrorMessage = (error: unknown, fallback = 'Не вдалося виконати операцію зі складом.') => {
  if (!error || typeof error !== 'object') return fallback
  const source = error as {
    data?: { detail?: unknown, message?: unknown }
    response?: { status?: number, _data?: { detail?: unknown, message?: unknown } }
  }
  const data = source.data || source.response?._data
  const detail = formatDetail(data?.detail)
  if (detail) {
    const messages: Record<string, string> = {
      'receipt_revision_conflict': 'Приймання вже змінив інший користувач. Перевірте оновлені дані перед повторним редагуванням.',
      'receipt_no_change': 'Дані не змінилися. Вкажіть нову кількість або собівартість чи закрийте форму.',
      'receipt_allocated_quantity_protected': 'Кількість не може бути меншою за вже розподілену на замовлення. Проведені розподіли не змінюються.',
      'receipt_insufficient_free_stock': 'Недостатньо вільного залишку для зменшення кількості. Зарезервовані товари не можна списати цим коригуванням.',
      'receipt_downstream_stock_activity': 'Після приймання вже були витрати або нові резерви. Зменшення кількості недоступне; собівартість можна виправити окремо.',
      'receipt_original_movement_missing': 'Не знайдено початковий рух цього приймання. Коригування не виконано; потрібна звірка складської історії.',
      'receipt_stock_quantity_out_of_range': 'Коригування створює некоректний залишок. Перевірте кількість.',
      'receipt_idempotency_conflict': 'Збережений запит не відповідає попередньому запиту з цим ключем. Перевірте історію змін перед новою операцією.',
      'Use corrections for posted receipts; direct edits require a draft': 'Статус приймання змінився. Для проведеного документа використовуйте коригування.',
      'Allocation order is terminal': 'Замовлення вже завершене або скасоване. Оновіть розподіл цієї позиції.',
      'Allocation requires ordered procurement': 'Позиція замовлення ще не позначена як замовлена у постачальника.',
      'Allocation exceeds outstanding order requirement': 'Розподіл перевищує кількість, яку ще потрібно отримати для замовлення.',
      'Edit would duplicate another receipt lot line': 'Така позиція з цією партією та собівартістю вже є у прийманні. Перевірте обидва рядки.',
      'Selected product already has a different barcode': 'Цей товар уже має інший штрихкод. Виберіть правильний товар; код не замінено.',
      'Barcode is already assigned to another product': 'Штрихкод уже належить іншому товару. Перевірте знайдену картку.',
      'Barcode or SKU is already assigned to another product': 'Штрихкод або SKU уже належить іншому товару. Знайдіть наявний товар або виправте SKU.',
      'Inventory posting permission is required': 'У вас немає права проведення. Передайте чернетку адміністратору.',
    }
    return messages[detail] || detail
  }
  if (typeof data?.message === 'string' && data.message.trim()) return data.message.trim()

  if (source.response?.status === 409) return 'Операцію відхилено через конфлікт даних. Оновіть дані та повторіть спробу.'
  if (source.response?.status === 422) return 'Перевірте заповнені поля та повторіть спробу.'
  if (source.response?.status === 404) return 'Товар або складський документ не знайдено.'
  if (source.response?.status === 403) return 'У вас немає прав для цієї складської операції.'
  return fallback
}

const fallbackIdempotencyKey = () => {
  const values = new Uint8Array(16)
  globalThis.crypto?.getRandomValues?.(values)
  if (values.some(value => value !== 0)) {
    values[6] = ((values[6] ?? 0) & 0x0f) | 0x40
    values[8] = ((values[8] ?? 0) & 0x3f) | 0x80
    const hex = [...values].map(value => value.toString(16).padStart(2, '0')).join('')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  }
  return `inventory-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`
}

export const createInventoryIdempotencyKey = (): string => globalThis.crypto?.randomUUID?.() || fallbackIdempotencyKey()

const freezeReceiptItemRequest = (receiptId: number, payload: InventoryReceiptItemCreate, key: string) => {
  const snapshot = { ...payload, allocations: (payload.allocations || []).map(item => Object.freeze({ ...item })) }
  Object.freeze(snapshot.allocations)
  return Object.freeze({
    receiptId,
    key,
    payload: Object.freeze(snapshot),
  })
}

export const createReceiptItemRequest = (receiptId: number, payload: InventoryReceiptItemCreate) =>
  freezeReceiptItemRequest(receiptId, payload, createInventoryIdempotencyKey())

export const receiptItemStorageKey = (receiptId: number) => `backoffice:inventory:receipt-item:${receiptId}`

export const restoreReceiptItemRequest = (storage: Pick<Storage, 'getItem'>, receiptId: number) => {
  const raw = storage.getItem(receiptItemStorageKey(receiptId))
  if (!raw) return null
  const stored = JSON.parse(raw)
  if (stored?.receiptId !== receiptId || typeof stored.key !== 'string' || !stored.key.trim() || stored.key.length > 128
    || !stored.payload || typeof stored.payload !== 'object'
    || !Number.isInteger(stored.payload.quantity) || stored.payload.quantity < 1
    || !Array.isArray(stored.payload.allocations)) throw new Error('Invalid pending receipt item request')
  return freezeReceiptItemRequest(receiptId, stored.payload, stored.key)
}

export const isDefiniteInventoryRejection = (error: unknown) => {
  const source = error as { statusCode?: number, status?: number, response?: { status?: number } } | null
  const status = source?.response?.status ?? source?.statusCode ?? source?.status
  return typeof status === 'number' && status >= 400 && status < 500 && status !== 408 && status !== 409
}

export const inventoryBalanceEvent = 'backoffice:inventory-balance-updated'

export function notifyInventoryBalanceChanged() {
  try {
    localStorage.setItem(inventoryBalanceEvent, String(Date.now()))
  }
  catch {
    // Storage may be blocked. The receipt has already been committed.
  }
}
