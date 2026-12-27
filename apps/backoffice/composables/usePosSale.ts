import type { PosCapabilities, PosCartCreate, PosCartQuote, PosCartRequest, PosCheckout, PosCreate, PosOffer, PosPage } from '~/types/posSale'
import { masterMonoPaymentUrl, useMasterMonoPaymentWindow } from '~/utils/masterMono'
import { closedPosAttachmentKey, parseSalesIntent, salesIntentStorageKey } from '~/utils/orderSales'
const root = '/backoffice/pos'
const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
const positive = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0
type SaleSelection = { intent_id: string; currency: 'UAH'; selection_only: true }
type SaleCommand = 'resume' | 'refresh' | 'handover' | 'verify-invoice'
interface SavedSale { key?: string; body: PosCreate | PosCartCreate | SaleSelection; offer?: PosOffer; proposed?: PosOffer; proposedQuote?: PosCartQuote; itemNames?: Record<number, string>; checkout_id?: string; command?: { operation: SaleCommand; key: string; revision: number } }
type ActiveSale = Pick<PosCheckout, 'checkout_id' | 'order_id' | 'status' | 'amount_minor' | 'revision'> & { products: string; payment_status?: PosCheckout['payment']['status']; intent_id?: string; employee?: PosCheckout['employee']; can_close?: boolean; product_ids?: number[] }
interface DeferredSale { record: SavedSale; summary: ActiveSale }
const saleSummary = (c: PosCheckout): ActiveSale => ({
  checkout_id: c.checkout_id, order_id: c.order_id, status: c.status, amount_minor: c.amount_minor, revision: c.revision,
  intent_id: c.intent_id, employee: c.employee, payment_status: c.payment?.status, can_close: c.actions?.can_close === true, products: c.items.map(item => item.name).join(', '), product_ids: c.items.map(item => item.product_id),
})
const unresolvedCreate = (c: PosCheckout) => c.status === 'requires_review' && c.payment.status === 'unknown'
  && c.payment.invoice_id === null && c.payment.qr_payload === null && c.receipt.status === 'not_requested'
  && c.handover.status === 'not_ready' && ['pending', 'confirmed'].includes(c.order_status)
  && c.blocking_reasons?.includes('creation_unknown')
const canParkBoundInvoice = (c: PosCheckout) => {
  if (!c.payment.invoice_id || !['pending', 'confirmed', 'paid'].includes(c.order_status)) return false
  if (c.payment.status === 'paid') return !!c.payment.confirmed_at
    && (c.status === 'paid_receipt_pending' || c.status === 'ready_to_handover') && c.handover.status !== 'handed_over'
  return ((c.status === 'awaiting_payment' && c.payment.status === 'pending')
    || (c.status === 'payment_processing' && c.payment.status === 'processing'))
    && c.payment.confirmed_at === null && c.receipt.status === 'not_requested' && c.handover.status === 'not_ready'
}
const canParkCheckout = (c: PosCheckout) => canParkBoundInvoice(c) || unresolvedCreate(c)
const hasVerifiableInvoice = (c: PosCheckout) => c.actions.can_verify_invoice === true
  && unresolvedCreate(c) && c.payment.confirmed_at === null && !c.actions.can_resume
export const posExpiredClosure = (c: Pick<PosCheckout, 'order_status' | 'status' | 'payment' | 'receipt' | 'handover' | 'blocking_reasons'>) => c.order_status === 'cancelled' && c.status === 'requires_review'
  && c.payment.status === 'expired'
  && (c.payment.invoice_id === null || c.blocking_reasons?.includes('master_mono_sale_closed') === true)
  && c.payment.qr_payload === null && c.payment.confirmed_at === null
  && c.receipt.status === 'not_requested' && c.handover.status === 'not_ready'
  && !c.blocking_reasons?.includes('master_mono_closed_conflict')
export const posRefundClosed = (c: PosCheckout) => c.order_status === 'cancelled'
  && c.payment.status === 'reversed' && c.handover.status === 'not_ready'
  && c.blocking_reasons?.includes('master_mono_refund_closed') === true
const canExitExpired = (c: PosCheckout) => posExpiredClosure(c) && c.blocking_reasons?.includes('master_mono_sale_closed') === true && c.actions.can_start_new
  && !c.actions.can_resume && !c.actions.can_refresh && !c.actions.can_handover && !c.actions.can_recover_invoice && c.actions.can_verify_invoice !== true
const quoteRevision = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
function matchesQuote(quote: PosCartQuote, cart: PosCartRequest) {
  return quote?.currency === 'UAH' && quoteRevision(quote.quote_revision) && quote.applied_promo_code === cart.promo_code
    && quote.promotion_id === (cart.promotion_id ?? null)
    && positive(quote.subtotal_minor) && positive(quote.amount_minor) && Number.isSafeInteger(quote.discount_minor)
    && quote.discount_minor >= 0 && quote.subtotal_minor - quote.discount_minor === quote.amount_minor
    && Array.isArray(quote.items) && quote.items.length === cart.items.length
    && cart.items.every(item => quote.items.some(line => line.product_id === item.product_id && line.quantity === item.quantity))
}
export const posCanAddOffer = (offer: PosOffer) => offer.available_quantity > 0 && (offer.can_sell
  || (offer.blocking_reasons.length === 1 && offer.blocking_reasons[0] === 'unsupported_zero_total_pos'))
const reasonLabels: Record<string, string> = {
  creation_unknown: 'Рахунок міг бути створений. Перечитайте стан цього продажу.',
  master_mono_disabled: 'Інтеграція mono недоступна.',
  master_mono_profile_conflict: 'Налаштування mono відрізняються від налаштувань на момент продажу.',
  master_mono_fiscal_policy_required: 'Потрібно перевірити фіскальні налаштування.',
  master_mono_proof_invalid: 'Дані від платіжного провайдера потребують перевірки.',
  master_mono_recovery_verification_required: 'Рахунок прив’язано. Спочатку потрібно звірити оплату.',
}
export const posBlockingReasons = (reasons?: string[]) => [...new Set((reasons || [])
  .map(reason => Object.hasOwn(reasonLabels, reason) ? reasonLabels[reason] : '').filter(Boolean))]
export const posMoney = (minor: number) => new Intl.NumberFormat('uk-UA', { style: 'currency', currency: 'UAH' }).format(minor / 100)
export const usePosSale = () => {
  const api = useApi(), auth = useAuthStore()
  const capabilities = shallowRef<PosCapabilities | null>(null), checkout = shallowRef<PosCheckout | null>(null)
  const offers = shallowRef<PosPage<PosOffer>>({ items: [], total: 0, page: 1, page_size: 20 })
  const active = shallowRef<PosPage<PosCheckout>>({ items: [], total: 0, page: 1, page_size: 20 })
  const deferred = shallowRef<DeferredSale[]>([])
  const otherSelection = shallowRef<SavedSale | null>(null)
  const activeLoading = ref(false), activeError = ref('')
  const searchActiveSales = shallowRef<ActiveSale[] | null>(null)
  let activeRequest = 0
  const activeSales = computed(() => {
    const summaries = new Map(deferred.value.map(row => [row.summary.checkout_id, row.summary]))
    const selected = checkout.value
    if (selected && !['completed', 'cancelled'].includes(selected.order_status)) summaries.set(selected.checkout_id, saleSummary(selected))
    else if (selected) summaries.delete(selected.checkout_id)
    for (const c of active.value.items) {
      if (c.checkout_id === selected?.checkout_id && ['completed', 'cancelled'].includes(selected.order_status)) continue
      const previous = summaries.get(c.checkout_id)
      if (c.employee?.user_id === auth.user?.id && uuid(c.checkout_id) && Array.isArray(c.items)
        && (!previous || c.revision >= previous.revision)) summaries.set(c.checkout_id, saleSummary(c))
    }
    return [...summaries.values()]
  })
  const activePage = computed(() => {
    const summaries = new Map(activeSales.value.map(row => [row.checkout_id, row]))
    return active.value.items.flatMap(row => summaries.get(row.checkout_id) ?? [])
  })
  const saved = shallowRef<SavedSale | null>(null), priceOffer = shallowRef<PosOffer | null>(null)
  const priceQuote = computed(() => saved.value?.proposedQuote || null)
  const cartLimits = computed(() => {
    const limits = capabilities.value?.cart_limits
    return positive(limits?.max_items) && positive(limits?.max_quantity) ? limits : null
  })
  const busy = ref(false), loading = ref(false), searchBusy = ref(false), error = ref(''), searchError = ref(''), storageFault = ref(false)
  const exitLockIssue = ref('')
  let generation = 0, searchGeneration = 0, timer: ReturnType<typeof setTimeout> | undefined
  let storageSnapshot: string | null = null, selectionToken: string | null = null
  let initFlight: Promise<void> | null = null, readFlight: Promise<void> | null = null
  const scope = computed(() => auth.user?.id && auth.user.is_active && auth.isAuthenticated ? `sc-pos:v1:${auth.user.id}` : '')
  const session = computed(() => JSON.stringify([scope.value, auth.sessionRevision, auth.user?.is_superuser, auth.user?.can_record_sales, auth.user?.can_accept_qr_payments]))
  const access = computed(() => !!scope.value && capabilities.value?.mode === 'mono_checkbox' && capabilities.value.can_search && !!auth.user?.is_active && (auth.user.is_superuser || (auth.user.can_record_sales === true && auth.user.can_accept_qr_payments === true)) && !storageFault.value)
  const allowed = computed(() => access.value && capabilities.value?.can_start === true && !otherSelection.value)
  const cashAllowed = computed(() => access.value && capabilities.value?.can_start_cash === true && !otherSelection.value)
  const savedCash = computed(() => !!saved.value && 'items' in saved.value.body && saved.value.body.cash_received_and_handed_over_minor !== undefined)
  const canSubmit = computed(() => savedCash.value ? cashAllowed.value : allowed.value)
  const canQuoteCart = computed(() => access.value && !!cartLimits.value)
  const selectionKey = () => `${scope.value}:selection`
  const invoiceAttachmentKey = (actor: number, orderId: number) => salesIntentStorageKey(actor, 'pos-attach-invoice', String(orderId))
  const hasInvoiceAttachment = (orderId: number) => !!auth.user && localStorage.getItem(invoiceAttachmentKey(auth.user.id, orderId)) !== null
  // Called only under the sale lock after the authoritative checkout read.
  const archiveClosedAttachment = (c: PosCheckout) => {
    const user = auth.user
    if (!user) return false
    const key = invoiceAttachmentKey(user.id, c.order_id)
    const raw = localStorage.getItem(key)
    if (raw === null) return true
    const pending = parseSalesIntent<{ invoice_id: unknown; expected_revision: unknown }>(raw)
    if (!user.is_superuser || !c.blocking_reasons?.includes('master_mono_sale_closed')
        || !pending || !uuid(pending.key) || pending.resultId !== undefined || Object.keys(pending.body).length !== 2
        || typeof pending.body.invoice_id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(pending.body.invoice_id)
        || !positive(pending.body.expected_revision) || pending.body.expected_revision !== c.revision - 1) return false
    const archive = closedPosAttachmentKey(user.id, c.order_id)
    const previous = localStorage.getItem(archive)
    if (previous !== null && previous !== raw) return false
    if (previous === null) localStorage.setItem(archive, raw)
    if (localStorage.getItem(key) !== raw) return false
    localStorage.removeItem(key)
    return true
  }
  const canDefer = computed(() => allowed.value && !!checkout.value && !!saved.value?.checkout_id
    && saved.value.checkout_id === checkout.value.checkout_id && !saved.value.command && canParkCheckout(checkout.value))
  const canStartSeparate = (cart: PosCartRequest) => {
    const selected = checkout.value
    return canDefer.value && !!selected && canParkBoundInvoice(selected)
      && (selected.items.length !== cart.items.length || selected.items.some(line =>
        !cart.items.some(item => item.product_id === line.product_id && item.quantity === line.quantity)))
  }
  const canStartNew = computed(() => {
    const c = checkout.value, record = saved.value
    if ((!allowed.value && !cashAllowed.value) || error.value || !c?.actions.can_start_new || !record
      || record.checkout_id !== c.checkout_id || record.command) return false
    if (c.status === 'completed' && c.handover.status === 'handed_over') return true
    return canExitExpired(c) || posRefundClosed(c)
  })
  const startNewIssue = computed(() => {
    const c = checkout.value
    if (!c || error.value) return ''
    if (posExpiredClosure(c) || posRefundClosed(c)) {
      if (saved.value?.command) return 'Є незавершена дія з цим продажем. Перечитайте його стан.'
      if (!access.value) return 'Доступ до продажів недоступний. Зверніться до адміністратора.'
      if (!capabilities.value?.can_start) return 'Нові продажі тимчасово призупинено.'
      if (!canStartNew.value) return 'Пошук поки недоступний. Перечитайте стан цього продажу.'
    }
    return canStartNew.value ? exitLockIssue.value : ''
  })
  const paymentWindow = useMasterMonoPaymentWindow(() => checkout.value?.payment)
  const paymentUrl = computed(() => {
    const c = checkout.value
    if (!access.value || !c || error.value || c.status !== 'awaiting_payment'
      || !['pending', 'confirmed'].includes(c.order_status) || c.payment.status !== 'pending'
      || c.payment.confirmed_at !== null || c.receipt.status !== 'not_requested'
      || c.handover.status !== 'not_ready' || !paymentWindow.value) return null
    return masterMonoPaymentUrl({
      invoice_id: c.payment.invoice_id,
      payment_url: c.payment.qr_payload,
      payment_url_source: c.payment.payment_url_source,
    })
  })
  const canHandover = computed(() => access.value && !busy.value && !loading.value && !error.value && checkout.value?.status === 'ready_to_handover' && checkout.value.payment.status === 'paid' && checkout.value.receipt.status === 'accepted' && checkout.value.handover.status === 'ready' && checkout.value.actions.can_handover)
  const canVerifyInvoice = computed(() => {
    const c = checkout.value, record = saved.value
    return !!(access.value && c && record?.checkout_id === c.checkout_id && hasVerifiableInvoice(c)
      && (!record.command || record.command.operation === 'verify-invoice'))
  })
  const stopTimer = () => { if (timer !== undefined) clearTimeout(timer); timer = undefined }
  const current = (v: number) => generation === v && !!scope.value
  const persist = (value: SavedSale | null, parked = deferred.value) => {
    if (!scope.value) return
    try {
      const token = value ? (saved.value?.body.intent_id === value.body.intent_id && selectionToken || crypto.randomUUID()) : null
      const raw = value || parked.length ? JSON.stringify({ version: 2, current: value, selection_token: token, deferred: parked }) : null
      sessionStorage.setItem(selectionKey(), token ?? '')
      if (raw) localStorage.setItem(scope.value, raw)
      else localStorage.removeItem(scope.value)
      storageSnapshot = raw
      selectionToken = token
      saved.value = value
      otherSelection.value = null
      deferred.value = parked
    }
    catch { storageFault.value = true; throw new Error('storage') }
  }
  const message = (cause: unknown) => {
    const status = (cause as { response?: { status?: number } })?.response?.status
    if (status === 401 || status === 403) { capabilities.value = null; return 'Доступ до продажу втрачено. Зверніться до адміністратора.' }
    if (status === 404) return 'Продаж не знайдено або немає доступу до нього.'
    return 'Результат ще не підтверджено. Відновіть цей самий продаж; не створюйте нову оплату.'
  }
  const withSaleLock = async (work: () => Promise<void>, onBusy?: () => void, wait = false) => {
    const v = generation, key = scope.value
    if (!key || storageFault.value) return
    if (!navigator.locks) { error.value = 'Для безпечної оплати відкрийте POS в актуальному браузері.'; return }
    try {
      await navigator.locks.request(key, { ifAvailable: !wait }, async lock => {
        if (!current(v)) return
        if (!lock) { onBusy?.(); return }
        if (localStorage.getItem(key) !== storageSnapshot) { reset(); return }
        await work()
      })
    } catch (cause) { if (current(v)) error.value = message(cause) }
  }
  const schedule = () => {
    stopTimer()
    const c = checkout.value
    if (scope.value && capabilities.value?.automatic_reconciliation_enabled && c && c.status !== 'completed' && !busy.value && c.poll_after_ms > 0) timer = setTimeout(() => { void poll() }, Math.max(1000, c.poll_after_ms))
  }
  const validateCheckout = (c: PosCheckout) => {
    const validPayment = c.payment?.provider === 'cash'
      ? c.receipt?.issuer === null && c.receipt.status === 'not_requested' && c.status === 'completed'
        && c.payment.status === 'paid' && c.handover?.status === 'handed_over' && !c.payment.qr_payload
      : c.payment?.provider === 'monobank' && c.receipt?.issuer === 'checkbox'
    if (!uuid(c.checkout_id) || !uuid(c.intent_id) || !positive(c.order_id) || !positive(c.revision) || !positive(c.amount_minor) || c.currency !== 'UAH' || !Array.isArray(c.items) || !c.items.length || !c.items.every(item => positive(item.product_id) && positive(item.quantity) && Number.isSafeInteger(item.total_minor) && item.total_minor >= 0) || c.employee.user_id !== auth.user?.id || !c.payment || !c.receipt || !c.handover || !c.actions || !validPayment || !['can_resume','can_refresh','can_handover','can_recover_invoice','can_start_new'].every(key => typeof c.actions[key as keyof PosCheckout['actions']] === 'boolean')) throw new Error('invalid state')
    if (saved.value && (c.intent_id !== saved.value.body.intent_id || (saved.value.checkout_id && c.checkout_id !== saved.value.checkout_id))) throw new Error('foreign intent')
  }
  const accept = (c: PosCheckout, v: number) => {
    if (!current(v)) return
    validateCheckout(c)
    if (checkout.value && c.checkout_id === checkout.value.checkout_id && c.revision < checkout.value.revision) return
    checkout.value = c; priceOffer.value = null
    if (saved.value) {
      const pending = saved.value.command
      const resolved = pending && (pending.operation === 'handover'
        ? c.handover.status === 'handed_over'
        : c.revision > pending.revision && (!!c.payment.invoice_id
          || (pending.operation === 'resume' && hasVerifiableInvoice(c))
          || (pending.operation === 'verify-invoice' && canExitExpired(c))))
      persist({ ...saved.value, checkout_id: c.checkout_id, proposed: undefined, proposedQuote: undefined, command: resolved ? undefined : pending })
    }
  }
  const read = <T,>(path: string, query?: Record<string, string | number | number[]>) => api<T>(`${root}${path}`, { query, retry: 0, cache: 'no-store' })
  const command = async (operation: SaleCommand) => {
    if (busy.value || loading.value || !access.value || !checkout.value || !saved.value) return
    if (saved.value.command && saved.value.command.operation !== operation) return
    const c = checkout.value
    const permitted = {
      handover: canHandover.value,
      resume: c.actions.can_resume && c.actions.can_verify_invoice !== true && c.status === 'prepared' && !c.payment.invoice_id,
      refresh: c.actions.can_refresh && !!c.payment.invoice_id,
      'verify-invoice': canVerifyInvoice.value,
    }
    if (!permitted[operation]) return
    const v = generation; busy.value = true; error.value = ''; stopTimer()
    try {
      const pending = saved.value.command || { operation, key: crypto.randomUUID(), revision: c.revision }
      persist({ ...saved.value, command: pending })
      const result = await api<PosCheckout>(`${root}/checkouts/${c.checkout_id}/${pending.operation}`, { method: 'POST', body: { expected_revision: pending.revision }, headers: { 'Idempotency-Key': pending.key }, retry: 0, cache: 'no-store' })
      if (!current(v)) return
      if (operation === 'verify-invoice' && result.order_id !== c.order_id) throw new Error('foreign order')
      accept(result, v); if (saved.value) persist({ ...saved.value, command: undefined })
    } catch (cause) {
      if (current(v)) {
        const failure = cause as { response?: { status?: number }; data?: { detail?: { code?: string } } }
        if (failure.response?.status === 409 && failure.data?.detail?.code === 'revision_conflict' && saved.value) persist({ ...saved.value, command: undefined })
        error.value = message(cause)
      }
    }
    finally { if (current(v)) { busy.value = false; schedule() } }
  }
  const create = async () => {
    if (busy.value || !canSubmit.value || !saved.value || priceOffer.value || priceQuote.value) return
    const v = generation, intent = saved.value
    if (!intent.key || 'selection_only' in intent.body || intent.checkout_id) return
    busy.value = true; error.value = ''; stopTimer()
    try {
      const result = await api<PosCheckout>(`${root}/checkouts`, { method: 'POST', body: intent.body, headers: { 'Idempotency-Key': intent.key }, retry: 0, cache: 'no-store' })
      accept(result, v)
    } catch (cause) {
      if (!current(v)) return
      const failure = cause as { response?: { status?: number }; data?: { detail?: { code?: string; current_offer?: PosOffer; current_quote?: PosCartQuote } } }
      const detail = failure.data?.detail
      if ('items' in intent.body) {
        if (failure.response?.status === 409 && detail?.code === 'price_changed' && detail.current_quote && matchesQuote(detail.current_quote, intent.body)) {
          persist({ ...intent, proposedQuote: detail.current_quote })
        } else if (!intent.checkout_id && failure.response?.status === 409 && detail?.code === 'master_mono_basket_invalid') {
          try {
            accept(await read<PosCheckout>(`/checkouts/by-intent/${intent.body.intent_id}`), v)
            if (current(v)) error.value = message(cause)
          } catch (lookup) {
            if (!current(v)) return
            const missing = lookup as { response?: { status?: number }; data?: { detail?: { code?: string } } }
            if (missing.response?.status === 404 && missing.data?.detail?.code === 'checkout_not_found') {
              persist(null)
              error.value = 'У кошику є товар, який mono не може додати до рахунку. Перевірте склад кошика.'
            } else error.value = message(lookup)
          }
        } else if (!intent.checkout_id && ((failure.response?.status === 409 && ['out_of_stock', 'promo_not_applicable', 'promotion_not_applicable', 'unsupported_zero_total_pos', 'cart_amount_unsupported'].includes(detail?.code || '')) || (failure.response?.status === 404 && detail?.code === 'product_unavailable'))) {
          persist(null)
          error.value = detail?.code === 'promo_not_applicable' ? 'Промокод більше не діє. Змініть або приберіть його.'
            : detail?.code === 'promotion_not_applicable' ? 'Акція більше не діє. Оберіть іншу або автоматичний розрахунок.'
              : 'Кошик змінився або не може бути оплачений. Перевірте товари й розрахунок.'
        } else error.value = message(cause)
      } else if (detail?.code === 'price_changed' && detail.current_offer?.id === intent.body.product_id && detail.current_offer.currency === 'UAH' && positive(detail.current_offer.amount_minor)) {
        priceOffer.value = detail.current_offer; persist({ ...intent, proposed: detail.current_offer })
      } else error.value = message(cause)
    } finally { if (current(v)) { busy.value = false; schedule() } }
  }
  const recover = async (retryMissing = true) => {
    if (!saved.value || busy.value || loading.value || !access.value || priceOffer.value || priceQuote.value) return
    const v = generation
    loading.value = true; error.value = ''
    try {
      const value = await read<PosCheckout>(`/checkouts/by-intent/${saved.value.body.intent_id}`)
      accept(value, v)
    } catch (cause) {
      if (!current(v)) return
      if ((cause as { response?: { status?: number } }).response?.status === 404 && !saved.value?.checkout_id) {
        loading.value = false
        if (canSubmit.value && retryMissing) await create()
        else error.value = canSubmit.value ? 'Рахунок ще не знайдено. Відновіть той самий запит.' : 'Нові рахунки призупинено. Збережений запит не створює нову оплату.'
        return
      }
      error.value = message(cause); return
    } finally { if (current(v)) loading.value = false }
    if (!current(v) || !checkout.value) return
    if (retryMissing) {
      const pending = saved.value?.command
      if (pending && pending.operation !== 'verify-invoice') await command(pending.operation)
      else if (!pending && checkout.value.actions.can_resume && checkout.value.status === 'prepared') await command('resume')
    }
    schedule()
  }
  const pollState = (): Promise<void> => {
    if (readFlight) return readFlight
    if (!checkout.value || busy.value || !scope.value) return Promise.resolve()
    const v = generation, id = checkout.value.checkout_id
    stopTimer()
    const request = (async () => {
      try { const value = await read<PosCheckout>(`/checkouts/${id}`); accept(value, v); if (current(v)) error.value = '' }
      catch (cause) { if (current(v)) error.value = message(cause) }
      finally { if (current(v)) { readFlight = null; schedule() } }
    })()
    readFlight = request; return request
  }
  // Keep the payment transition and its one completion command under the
  // same checkout lock. Merely restoring an old selection must not post.
  const advancePayment = (work: () => Promise<void>) => withSaleLock(async () => {
    const before = checkout.value
    const version = generation
    await work()
    const after = checkout.value
    if (!current(version) || !before || !after || before.checkout_id !== after.checkout_id ||
        before.intent_id !== after.intent_id || before.order_id !== after.order_id ||
        before.status === 'ready_to_handover' || before.status === 'completed' ||
        after.order_status === 'cancelled' || after.order_status === 'completed' ||
        !canHandover.value || saved.value?.command) return
    await command('handover')
  })
  const poll = async () => {
    const v = generation
    await advancePayment(pollState)
    if (current(v)) schedule()
  }
  const readSaved = async () => {
    let readOk = false
    await advancePayment(async () => {
      if (!access.value || !checkout.value || busy.value || loading.value) return
      const v = generation
      loading.value = true
      try { await pollState(); readOk = current(v) && !error.value; if (readOk) exitLockIssue.value = '' }
      finally { if (current(v)) loading.value = false }
    })
    return readOk
  }
  const init = (): Promise<void> => {
    if (initFlight) return initFlight
    if (!scope.value) return Promise.resolve()
    const v = generation
    const request = (async () => {
      loading.value = true; error.value = ''
      try {
        const cap = await read<PosCapabilities>('/capabilities')
        if (!current(v)) return
        capabilities.value = cap
        const requestId = ++activeRequest
        const list = await read<PosPage<PosCheckout>>('/checkouts/active', { page: 1, page_size: 20 })
        if (!current(v)) return
        if (requestId === activeRequest) active.value = list
      } catch (cause) { if (current(v)) error.value = message(cause) }
      finally { if (current(v)) loading.value = false }
      if (current(v) && access.value && saved.value && !priceOffer.value && !priceQuote.value) await withSaleLock(() => recover(false))
    })()
    initFlight = request; void request.finally(() => { if (current(v)) initFlight = null }); return request
  }
  const readActive = async (page: number, productIds?: number[]) => {
    const query: Record<string, string | number | number[]> = productIds ? { page, page_size: 50, product_id: productIds } : { page, page_size: 20, sort: 'priority' }
    const result = await read<PosPage<PosCheckout>>('/checkouts/active', query)
    if (result.page !== page || !Array.isArray(result.items) || !positive(result.page_size)
      || !Number.isSafeInteger(result.total) || result.total < 0) throw new Error('invalid active page')
    return result
  }
  const searchOpenSales = async (v: number, request: number, productIds: number[]) => {
    const matches: ActiveSale[] = []
    try {
      for (let page = 1; ; page++) {
        const result = await readActive(page, productIds)
        if (!current(v) || request !== searchGeneration) return
        for (const c of result.items) {
          if (c.employee?.user_id === auth.user?.id && uuid(c.checkout_id) && Array.isArray(c.items)
            && !['completed', 'cancelled'].includes(c.order_status)) matches.push(saleSummary(c))
        }
        if (!result.items.length || page * result.page_size >= result.total) break
      }
      searchActiveSales.value = matches
    } catch { /* Search results remain usable if the open-sales list is unavailable. */ }
  }
  const search = async (query: string, page = 1) => {
    if (!access.value) return
    const v = generation, request = ++searchGeneration
    searchBusy.value = true; searchError.value = ''; searchActiveSales.value = null
    try {
      const result = await read<PosPage<PosOffer>>('/products', { q: query.slice(0,120), page, page_size: 20 })
      if (current(v) && request === searchGeneration) {
        offers.value = result
        if (result.items.length) void searchOpenSales(v, request, result.items.map(item => item.id))
      }
    }
    catch {
      if (!current(v) || request !== searchGeneration) return
      clearSearchResults()
      searchError.value = 'Не вдалося знайти товари. Спробуйте ще раз.'
    }
    finally { if (current(v) && request === searchGeneration) searchBusy.value = false }
  }
  const clearSearchResults = () => {
    searchGeneration++
    searchActiveSales.value = null
    offers.value = { items: [], total: 0, page: 1, page_size: 20 }
    searchBusy.value = false
    searchError.value = ''
  }
  const getCartQuote = async (cart: PosCartRequest) => {
    if (!canQuoteCart.value) throw new Error('cart unavailable')
    const v = generation
    try {
      const quote = await api<PosCartQuote>(`${root}/cart/quote`, { method: 'POST', body: cart, retry: 0, cache: 'no-store' })
      if (!current(v) || !matchesQuote(quote, cart)) throw new Error('invalid quote')
      return quote
    } catch (cause) {
      const status = (cause as { response?: { status?: number } })?.response?.status
      if (current(v) && (status === 401 || status === 403)) error.value = message(cause)
      throw cause
    }
  }
  const startCart = (cart: PosCartRequest, quote: PosCartQuote, itemNames: Record<number, string>, options?: { cash?: boolean; separate?: boolean; onSubmitted?: (intentId: string) => void }) => withSaleLock(async () => {
    const permitted = options?.cash ? cashAllowed : allowed
    if (!permitted.value || !cartLimits.value || busy.value || loading.value || !matchesQuote(quote, cart)) return
    const v = generation
    if (options?.separate && canStartSeparate(cart)) await parkCurrent()
    if (!current(v) || !permitted.value || saved.value || checkout.value) return
    const intentId = crypto.randomUUID()
    persist({
      key: crypto.randomUUID(), itemNames,
      body: { ...cart, ...(options?.cash ? { cash_received_and_handed_over_minor: quote.amount_minor } : {}), intent_id: intentId, currency: 'UAH', quote_revision: quote.quote_revision },
    })
    options?.onSubmitted?.(intentId)
    await create()
  })
  const confirmPrice = async () => {
    if (!saved.value || busy.value || !canSubmit.value) return
    if ('items' in saved.value.body) {
      if (!priceQuote.value) return
      try {
        persist({ ...saved.value, body: { ...saved.value.body, ...(savedCash.value ? { cash_received_and_handed_over_minor: priceQuote.value.amount_minor } : {}), quote_revision: priceQuote.value.quote_revision }, proposedQuote: undefined })
        await create()
      } catch (cause) { error.value = message(cause) }
      return
    }
    if (!priceOffer.value || 'selection_only' in saved.value.body) return
    try { persist({ ...saved.value, body: { ...saved.value.body, expected_amount_minor: priceOffer.value.amount_minor }, offer: priceOffer.value, proposed: undefined }); priceOffer.value = null; await create() }
    catch (cause) { error.value = message(cause) }
  }
  const hasPendingClose = (c: PosCheckout) => {
    const actor = c.employee.user_id
    return localStorage.getItem(salesIntentStorageKey(actor, 'pos-close-expired-unpaid', String(c.order_id))) !== null
      || localStorage.getItem(salesIntentStorageKey(actor, 'pos-close-checkout', c.checkout_id)) !== null
  }
  const parkCurrent = async () => {
    if (!canDefer.value || busy.value || loading.value || !checkout.value || !saved.value) return
    const record = saved.value, c = checkout.value, v = generation
    loading.value = true; error.value = ''; stopTimer()
    try {
      if (hasInvoiceAttachment(c.order_id) || hasPendingClose(c)) {
        error.value = 'Є незавершена дія з рахунком. Спочатку перечитайте стан цього продажу.'
        return
      }
      const freshCapabilities = await read<PosCapabilities>('/capabilities')
      if (!current(v)) return
      capabilities.value = freshCapabilities
      if (!allowed.value) {
        error.value = 'Нові продажі зараз недоступні. Поточний продаж залишився відкритим.'
        return
      }
      const latest = await read<PosCheckout>(`/checkouts/${c.checkout_id}`)
      if (!current(v)) return
      validateCheckout(latest)
      if (latest.checkout_id !== c.checkout_id || latest.intent_id !== c.intent_id || latest.order_id !== c.order_id) throw new Error('foreign checkout')
      if (latest.revision < c.revision || latest.payment.invoice_id !== c.payment.invoice_id || !canParkCheckout(latest)) {
        accept(latest, v)
        error.value = 'Стан продажу змінився. Перевірте його перед наступною дією.'
        return
      }
      if (hasInvoiceAttachment(c.order_id) || hasPendingClose(c)) {
        error.value = 'Є незавершена дія з рахунком. Спочатку перечитайте стан цього продажу.'
        return
      }
      persist(null, [{ record, summary: saleSummary(latest) }, ...deferred.value.filter(row => row.summary.checkout_id !== c.checkout_id)])
      checkout.value = null
      priceOffer.value = null
      return true
    } catch (cause) { if (current(v)) error.value = message(cause) }
    finally { if (current(v)) { loading.value = false; schedule() } }
    return false
  }
  const deferCurrent = async () => {
    let deferred = false
    await withSaleLock(async () => {
      deferred = await parkCurrent() === true
      if (deferred) clearSearchResults()
    })
    return deferred
  }
  const selectExisting = async (record: SavedSale, parked = deferred.value, expectedOrderId?: number, pinCheckout = false) => {
    const v = generation, originalJournal = storageSnapshot
    loading.value = true; error.value = ''
    try {
      const latest = await read<PosCheckout>(pinCheckout && record.checkout_id ? `/checkouts/${record.checkout_id}` : `/checkouts/by-intent/${record.body.intent_id}`)
      if (!current(v)) return
      if (localStorage.getItem(scope.value) !== originalJournal) { reset(); return }
      validateCheckout(latest)
      if (latest.intent_id !== record.body.intent_id || (record.checkout_id && latest.checkout_id !== record.checkout_id)
          || (expectedOrderId !== undefined && latest.order_id !== expectedOrderId)) throw new Error('foreign selection')
      if (pinCheckout && ['completed', 'cancelled'].includes(latest.order_status)) {
        error.value = 'Стан продажу змінився. Перечитайте його в історії.'
        return
      }
      persist({ ...record, checkout_id: latest.checkout_id }, parked)
      accept(latest, v)
    } catch (cause) { if (current(v)) error.value = message(cause) }
    finally { if (current(v)) { loading.value = false; schedule() } }
  }
  const reconcileClosedActive = async (closed: PosCheckout) => {
    if (closed.order_status !== 'cancelled' || closed.employee.user_id !== auth.user?.id) return
    await withSaleLock(async () => {
      const selected = checkout.value
      if (selected?.checkout_id === closed.checkout_id && selected.order_id === closed.order_id
          && selected.intent_id === closed.intent_id && selected.revision <= closed.revision) accept(closed, generation)
      const remaining = deferred.value.filter(({ record, summary }) => summary.checkout_id !== closed.checkout_id
        || summary.order_id !== closed.order_id || record.body.intent_id !== closed.intent_id || summary.revision >= closed.revision)
      if (remaining.length === deferred.value.length || !storageSnapshot) return
      const journal = JSON.parse(storageSnapshot)
      const raw = journal.current || remaining.length ? JSON.stringify({ ...journal, deferred: remaining }) : null
      if (raw) localStorage.setItem(scope.value, raw)
      else localStorage.removeItem(scope.value)
      storageSnapshot = raw
      deferred.value = remaining
    }, undefined, true)
  }
  const resumeActive = async (selection: Pick<ActiveSale, 'checkout_id'> & Partial<Pick<PosCheckout, 'intent_id' | 'employee' | 'order_id'>>) => {
    if (busy.value || loading.value || saved.value || otherSelection.value || !access.value) return
    const pinned = !!selection.intent_id && positive(selection.order_id) && selection.employee?.user_id === auth.user?.id
    if (selection.intent_id && !pinned) { error.value = 'Не вдалося підтвердити цей продаж.'; return }
    const parked = deferred.value.find(row => row.summary.checkout_id === selection.checkout_id)
    if (parked) {
      if (pinned && (parked.record.body.intent_id !== selection.intent_id || parked.summary.order_id !== selection.order_id)) {
        error.value = 'Збережений продаж не збігається з історією.'
        return
      }
      await selectExisting(parked.record, deferred.value.filter(row => row !== parked), selection.order_id, pinned)
      return
    }
    const c = pinned ? selection : active.value.items.find(row => row.checkout_id === selection.checkout_id)
    if (c?.employee?.user_id === auth.user?.id && c && uuid(c.checkout_id) && uuid(c.intent_id)) {
      await selectExisting({ body: { intent_id: c.intent_id, currency: 'UAH', selection_only: true }, checkout_id: c.checkout_id }, undefined, c.order_id, pinned)
    }
  }
  const openOtherSelection = async () => {
    if (!otherSelection.value || saved.value || loading.value || busy.value || !access.value) return
    const record = otherSelection.value, v = generation, originalJournal = storageSnapshot
    loading.value = true; error.value = ''
    try {
      const latest = await read<PosCheckout>(record.checkout_id ? `/checkouts/${record.checkout_id}` : `/checkouts/by-intent/${record.body.intent_id}`)
      if (!current(v)) return
      validateCheckout(latest)
      if (latest.intent_id !== record.body.intent_id || (record.checkout_id && latest.checkout_id !== record.checkout_id)) throw new Error('foreign selection')
      if (localStorage.getItem(scope.value) !== originalJournal) { reset(); return }
      if (!record.command && canExitExpired(latest)) {
        if (!archiveClosedAttachment(latest)) {
          error.value = 'Є незавершена звірка рахунку. Зверніться до адміністратора щодо цього продажу.'
          return
        }
        clearSearchResults()
        persist(null)
        return
      }
      persist({ ...record, checkout_id: latest.checkout_id })
      accept(latest, v)
    } catch (cause) {
      if (current(v)) error.value = message(cause)
    } finally {
      if (current(v)) { loading.value = false; schedule() }
    }
  }
  const moreActive = computed(() => active.value.page * active.value.page_size < active.value.total)
  const loadMoreActive = () => {
    if (moreActive.value && !activeLoading.value) return refreshActive(active.value.page + 1)
  }
  const refreshActive = async (page = 1) => {
    if (!access.value) return
    const v = generation, request = ++activeRequest
    const valid = () => current(v) && request === activeRequest
    activeLoading.value = true
    activeError.value = ''
    try {
      const result = await readActive(page)
      if (!valid()) return
      const items = new Map<string, PosCheckout>()
      if (page > 1) for (const row of active.value.items) items.set(row.checkout_id, row)
      for (const row of result.items) items.set(row.checkout_id, row)
      active.value = { ...result, items: [...items.values()] }
    } catch {
      if (valid()) activeError.value = 'Не вдалося оновити відкриті продажі. Спробуйте ще раз.'
    } finally { if (valid()) activeLoading.value = false }
  }
  const validateRecord = (value: SavedSale) => {
    if (!uuid(value.body?.intent_id) || value.body.currency !== 'UAH' || (value.checkout_id && !uuid(value.checkout_id)) || (value.command && (!uuid(value.command.key) || !['resume','refresh','handover','verify-invoice'].includes(value.command.operation) || !positive(value.command.revision)))) throw new Error('invalid saved sale')
    if ('selection_only' in value.body) {
      if (value.body.selection_only !== true || !uuid(value.checkout_id) || value.key || value.proposed || value.proposedQuote) throw new Error('invalid selection')
      return value
    }
    if (!uuid(value.key)) throw new Error('invalid saved key')
    if ('items' in value.body) {
      const items = value.body.items
      if (!Array.isArray(items) || !items.length || !items.every(item => positive(item.product_id) && positive(item.quantity)) || new Set(items.map(item => item.product_id)).size !== items.length || !quoteRevision(value.body.quote_revision) || (value.body.promo_code !== null && typeof value.body.promo_code !== 'string') || (value.body.promotion_id != null && (!positive(value.body.promotion_id) || !!value.body.promo_code)) || (value.proposedQuote && !matchesQuote(value.proposedQuote, value.body))) throw new Error('invalid saved cart')
    } else if (!positive(value.body.product_id) || !positive(value.body.expected_amount_minor) || value.body.quantity !== 1 || !value.offer) throw new Error('invalid saved sale')
    return value
  }
  const restore = (raw: string) => {
    const parsed = JSON.parse(raw)
    if (parsed?.version === 2) {
      if (!Array.isArray(parsed.deferred)) throw new Error('invalid deferred sales')
      const records: DeferredSale[] = parsed.deferred
      const ids = new Set<string>()
      for (const { record, summary } of records) {
        validateRecord(record)
        if (!summary || !uuid(summary.checkout_id) || record.checkout_id !== summary.checkout_id || ids.has(summary.checkout_id)
          || !positive(summary.order_id) || !positive(summary.revision) || !positive(summary.amount_minor) || typeof summary.products !== 'string' || typeof summary.status !== 'string') throw new Error('invalid deferred sale')
        ids.add(summary.checkout_id)
      }
      const selected = parsed.current === null ? null : validateRecord(parsed.current)
      if (selected?.checkout_id && ids.has(selected.checkout_id)) throw new Error('duplicate checkout')
      if (selected && !uuid(parsed.selection_token)) throw new Error('invalid selection token')
      deferred.value = records
      if (selected && sessionStorage.getItem(selectionKey()) === parsed.selection_token) {
        saved.value = selected
        selectionToken = parsed.selection_token
      } else {
        otherSelection.value = selected
        sessionStorage.setItem(selectionKey(), '')
      }
    } else {
      saved.value = validateRecord(parsed)
      selectionToken = crypto.randomUUID()
      sessionStorage.setItem(selectionKey(), selectionToken)
    }
    priceOffer.value = saved.value?.proposed || null
  }
  const exitToSearch = async () => {
    exitLockIssue.value = ''
    const c = checkout.value
    if (!c || busy.value || loading.value || !canStartNew.value) return
    const v = generation, originalJournal = storageSnapshot
    try {
      if (posExpiredClosure(c)) {
        // A late bank conflict can revoke the exit. Read the same sale under the tab lock.
        loading.value = true
        try {
          const latest = await read<PosCheckout>(`/checkouts/${c.checkout_id}`)
          if (!current(v)) return
          if (localStorage.getItem(scope.value) !== originalJournal) { reset(); return }
          if (latest.order_id !== c.order_id || latest.revision < c.revision) throw new Error('stale closure')
          accept(latest, v)
          if (!posExpiredClosure(latest) || !canStartNew.value) return
          if (!archiveClosedAttachment(latest)) {
            error.value = 'Є незавершена звірка рахунку. Зверніться до адміністратора щодо цього продажу.'
            return
          }
        } finally { if (current(v)) loading.value = false }
      }
      stopTimer()
      persist(null)
      clearSearchResults()
      checkout.value = null
      priceOffer.value = null
      await init()
    } catch (cause) { if (current(v)) error.value = message(cause) }
  }
  const startNew = () => withSaleLock(exitToSearch, () => {
    exitLockIssue.value = 'Перевірка продажу ще триває або POS зайнятий в іншій вкладці. Спробуйте ще раз.'
  })
  const reset = () => {
    exitLockIssue.value = ''
    generation++; searchGeneration++; stopTimer(); initFlight = null; readFlight = null
    capabilities.value = null; checkout.value = null; saved.value = null; priceOffer.value = null; busy.value = false; loading.value = false; searchBusy.value = false; error.value = ''; searchError.value = ''; storageFault.value = false
    searchActiveSales.value = null
    offers.value = {items:[],total:0,page:1,page_size:20}; active.value = {items:[],total:0,page:1,page_size:20}
    deferred.value = []; otherSelection.value = null; activeLoading.value = false; activeError.value = ''
    storageSnapshot = null; selectionToken = null
    if (!scope.value) return
    try { storageSnapshot = localStorage.getItem(scope.value); if (storageSnapshot) restore(storageSnapshot) } catch { storageFault.value = true; error.value = 'Не вдалося прочитати збережений продаж. Зверніться до адміністратора; нову оплату не створюйте.' }
    if (!storageFault.value) void init()
  }
  watch(session, reset, { immediate: true, flush: 'sync' })
  const storageChanged = (event: StorageEvent) => { if (event.key === scope.value) reset() }
  if (import.meta.client) window.addEventListener('storage', storageChanged)
  onScopeDispose(() => { generation++; stopTimer(); if (import.meta.client) window.removeEventListener('storage', storageChanged) })
  return { capabilities, checkout, offers, active, activeSales, activePage, searchActiveSales, activeLoading, activeError, moreActive, loadMoreActive, refreshActive, reconcileClosedActive, otherSelection, openOtherSelection: () => withSaleLock(openOtherSelection, () => { error.value = 'POS зайнятий в іншій вкладці. Спробуйте ще раз.' }), canDefer, canStartSeparate, deferCurrent, priceOffer, priceQuote, cartLimits, saved, busy, loading, searchBusy, error, searchError, storageFault, access, allowed, cashAllowed, savedCash, canSubmit, canQuoteCart, paymentUrl, canHandover, canStartNew, startNewIssue, init, search, getCartQuote, startCart, confirmPrice: () => withSaleLock(confirmPrice), resumeActive: (c: Parameters<typeof resumeActive>[0]) => withSaleLock(() => resumeActive(c), () => { error.value = 'POS зайнятий в іншій вкладці. Спробуйте ще раз.' }), recover: () => withSaleLock(() => recover()), readSelection: () => withSaleLock(() => recover(false)), readSaved, poll, resume: () => advancePayment(() => command('resume')), canVerifyInvoice, verifyInvoice: () => advancePayment(() => command('verify-invoice')), handover: () => withSaleLock(() => command('handover')), refresh: () => advancePayment(() => command('refresh')), startNew }
}
