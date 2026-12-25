<script setup lang="ts">
import type { ReceiptEditAction } from '~/components/modals/inventory/receiptTypes'
import { AdjustmentsHorizontalIcon, ArrowDownTrayIcon, ArrowLeftIcon, ArrowPathIcon, BanknotesIcon, ChevronLeftIcon, ChevronRightIcon, ClipboardDocumentCheckIcon, DocumentPlusIcon, PencilSquareIcon, PlusIcon, XMarkIcon, CalendarDaysIcon, ChatBubbleBottomCenterTextIcon, CubeIcon, DocumentTextIcon, MagnifyingGlassIcon, ShoppingBagIcon, TagIcon } from '@heroicons/vue/24/outline'
import type { InventoryProduct, InventoryReceipt as Receipt, InventoryReceiptItem, InventoryReceiptChange } from '~/types/inventory'
import { notifyInventoryBalanceChanged, createInventoryIdempotencyKey, createReceiptItemRequest, inventoryApiErrorMessage, isDefiniteInventoryRejection, receiptItemStorageKey, restoreReceiptItemRequest } from '~/utils/inventory'

import { receiptEditStorageKey, restoreReceiptEdit, type PendingReceiptEdit } from '~/utils/inventoryReceiptEdits'

interface Requirement { orderItemId: number, quantity: number }

provide('compactFieldHints', true)

const auth = useAuthStore()
const canPostInventory = computed(() => Boolean(auth.user?.is_superuser || (auth.user?.can_post_inventory && auth.user?.master_id == null && auth.user?.role !== 'master')))

const api = useBackofficeApi()
const route = useRoute()
const router = useRouter()
const toast = useBaseToastNotification()
const receipt = ref<Receipt | null>(null)
const loadingReceipt = ref(false)
const creating = ref(false)
const loadingPrefill = ref(false)
const adding = ref(false)
const modal = useModalStore()
let receiptDialogs = new AbortController()
const editItem = ref<InventoryReceiptItem | null>(null)
const editOpen = computed(() => editItem.value !== null)
const editBaseRevision = ref<number | null>(null)
const editing = ref(false)
const editError = ref('')
const pendingEdit = shallowRef<PendingReceiptEdit | null>(null)
const editStorageError = ref(false)
const editLocked = computed(() => editing.value || Boolean(pendingEdit.value) || editStorageError.value)
const receiptChanges = ref<InventoryReceiptChange[]>([])
const historyPage = ref(1)
const historyTotal = ref(0)
const historyBusy = ref(false)
const historyError = ref('')
const pendingAdd = shallowRef<ReturnType<typeof createReceiptItemRequest> | null>(null)
const addOutcomeUncertain = ref(false)
const pendingStorageError = ref(false)
const addLocked = computed(() => adding.value || Boolean(pendingAdd.value) || pendingStorageError.value || editOpen.value || editLocked.value)
const posting = ref(false)
const errorMessage = ref('')
const { formatDateTime, formatMoney, todayInput } = useBookingFormatting()
const defaultReason = () => 'Поставка · ' + todayInput().split('-').reverse().join('.')
const initialReason = ref(defaultReason())
const reason = ref(initialReason.value)
const comment = ref('')
const picker = ref<{ $el: HTMLButtonElement } | null>(null)
const selectedProduct = ref<InventoryProduct | null>(null)
const quantity = ref<number | null>(1)
const unitCost = ref<number | null>(null)
const quantityFields = ref<HTMLElement | null>(null)
const batchNumber = ref('')
const expirationDate = ref('')
const allocationQuantities = ref<Record<number, number | null>>({})
const createOutcomeUncertain = ref(false)
const createKey = ref('')
const pendingCreate = ref<{ key: string, payload: { reason: string, comment: string | null } } | null>(null)
const createStorageKey = `backoffice:inventory:receipt-create:${auth.user?.id}`
const postKey = ref('')
const postError = ref('')
const kyivDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv' })
const paymentDate = ref(kyivDay.format(new Date()))
const postingDay = computed(() => receipt.value?.posted_at ? kyivDay.format(new Date(receipt.value.posted_at)) : '')
const displayDay = (day: string) => day.split('-').reverse().join('.')
const postedBalances = ref<Record<number, InventoryProduct>>({})
const pickerBusy = ref(false)
let receiptLoadRequest = 0
let balanceLoadRequest = 0
let productLookupRequest = 0
let editRestoreGeneration = 0

const readId = (value: unknown) => typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : null
const receiptIdFromRoute = computed(() => readId(route.query.id))
const routeProductId = computed(() => readId(route.query.product_id))
const isPosted = computed(() => receipt.value?.status === 'posted')
const showDraftTotal = computed(() => !isPosted.value && Boolean(receipt.value?.items.length))
const dockDraftTotal = computed(() => showDraftTotal.value && !selectedProduct.value)
const requirements = computed<Requirement[]>(() => selectedProduct.value?.id === routeProductId.value && typeof route.query.requirements === 'string'
  ? route.query.requirements.split(',').map(part => {
      const [id, amount] = part.split(':')
      return { orderItemId: Number(id), quantity: Number(amount) }
    }).filter(item => Number.isInteger(item.orderItemId) && item.orderItemId > 0 && Number.isInteger(item.quantity) && item.quantity > 0)
  : [])
const allocationTotal = computed(() => Object.values(allocationQuantities.value).reduce<number>((sum, value) => sum + (Number(value ?? 0) || 0), 0))
const unfinishedItem = computed(() => Boolean(selectedProduct.value || pendingAdd.value || pendingStorageError.value || pickerBusy.value))
const hasUnsavedChanges = computed(() => editOpen.value || editLocked.value || (!isPosted.value && (
  unfinishedItem.value || (!receipt.value && (reason.value !== initialReason.value || Boolean(comment.value)))
)))

const loadPostedBalances = async (next: Receipt) => {
  const request = receiptLoadRequest
  const balanceRequest = ++balanceLoadRequest
  const products = await Promise.all([...new Set(next.items.map(item => item.product_id))].map(async (productId) => {
    try { return await api.getInventoryProduct(productId) }
    catch { return null }
  }))
  if (balanceRequest !== balanceLoadRequest || request !== receiptLoadRequest || receiptIdFromRoute.value !== next.id || receipt.value?.id !== next.id) return
  postedBalances.value = Object.fromEntries(products.filter((product): product is InventoryProduct => Boolean(product)).map(product => [product.id, product]))
}
const setReceipt = (next: Receipt) => {
  receipt.value = next
  postedBalances.value = {}
  void loadPostedBalances(next)
}
const loadReceipt = async (id = receiptIdFromRoute.value) => {
  if (!id || adding.value || posting.value || editing.value) return
  const request = ++receiptLoadRequest
  loadingReceipt.value = true
  errorMessage.value = ''
  try {
    const next = await api.getInventoryReceipt(id) as Receipt
    if (request === receiptLoadRequest && receiptIdFromRoute.value === id) setReceipt(next)
  }
  catch (cause) {
    if (request === receiptLoadRequest) errorMessage.value = inventoryApiErrorMessage(cause, 'Не вдалося завантажити приймання.')
  }
  finally { if (request === receiptLoadRequest) loadingReceipt.value = false }
}
const resetLine = () => {
  quantity.value = 1
  unitCost.value = null
  batchNumber.value = ''
  expirationDate.value = ''
  allocationQuantities.value = {}
}
const clearSelectedProduct = () => {
  if (pendingAdd.value) return
  ++productLookupRequest
  selectedProduct.value = null
  resetLine()
}
const searchProducts = async () => {
  const draft = receipt.value
  if (!draft || isPosted.value || pickerBusy.value || addLocked.value || posting.value || loadingReceipt.value) return
  const { signal } = receiptDialogs
  const active = selectedProduct.value
  pickerBusy.value = true
  try {
    const product = await modal.open('inventory.search', {
      compactMobile: true, receiving: true, activeProductId: active?.id,
    }, { signal })
    if (!product || signal.aborted || receipt.value !== draft || selectedProduct.value !== active) return
    if (active && active.id !== product.id) return
    selectProduct(product, active?.id === product.id)
  }
  finally {
    if (!signal.aborted) {
      pickerBusy.value = false
      nextTick(() => picker.value?.$el.focus({ preventScroll: true }))
    }
  }
}
const selectProduct = (product: InventoryProduct, repeatedScan = false) => {
  if (addLocked.value || posting.value || isPosted.value) return
  ++productLookupRequest
  if (selectedProduct.value?.id !== product.id) {
    resetLine()
    const cost = product.purchase_unit_cost
    const parsed = cost == null || String(cost).trim() === '' ? NaN : Number(cost)
    unitCost.value = Number.isFinite(parsed) && parsed >= 0 ? parsed : null
  }
  else if (repeatedScan) quantity.value = Math.max(1, Number(quantity.value || 0) + 1)
  selectedProduct.value = product
  if (typeof window !== 'undefined' && receipt.value && !repeatedScan) void nextTick(() => {
    const fields = quantityFields.value
    if (fields && fields.getBoundingClientRect().bottom > window.innerHeight - 120) {
      fields.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    }
  })
}
const cancelLine = () => {
  if (addLocked.value || posting.value) return
  errorMessage.value = ''
  clearSelectedProduct()
  nextTick(() => picker.value?.$el.focus())
}
const createReceipt = async () => {
  if (loadingPrefill.value) return
  if (loadingReceipt.value || receiptIdFromRoute.value || !reason.value.trim() || creating.value) { errorMessage.value = 'Вкажіть причину приймання.'; return }
  errorMessage.value = ''
  creating.value = true
  if (!pendingCreate.value) {
    pendingCreate.value = { key: createInventoryIdempotencyKey(), payload: { reason: reason.value.trim(), comment: comment.value.trim() || null } }
    try { sessionStorage.setItem(createStorageKey, JSON.stringify(pendingCreate.value)) }
    catch { pendingCreate.value = null; creating.value = false; errorMessage.value = 'Не вдалося зберегти безпечний повтор. Чернетку не надіслано.'; return }
  }
  const previouslyUncertain = createOutcomeUncertain.value
  createOutcomeUncertain.value = true
  createKey.value = pendingCreate.value.key
  const request = receiptLoadRequest
  try {
    const next = await api.createInventoryReceipt(pendingCreate.value.payload, createKey.value) as Receipt
    if (request !== receiptLoadRequest || receiptIdFromRoute.value) return
    setReceipt(next)
    await router.replace({ query: { ...route.query, id: String(next.id) } })
    sessionStorage.removeItem(createStorageKey)
    pendingCreate.value = null
    if (!selectedProduct.value) nextTick(() => picker.value?.$el.focus())
  }
  catch (cause) {
    if (!previouslyUncertain && isDefiniteInventoryRejection(cause)) {
      try { sessionStorage.removeItem(createStorageKey); pendingCreate.value = null; createOutcomeUncertain.value = false } catch { /* Preserve the retry intent if storage cannot be cleared. */ }
    }
    if (request === receiptLoadRequest && !receiptIdFromRoute.value) errorMessage.value = inventoryApiErrorMessage(cause, 'Не вдалося створити чернетку приймання. Повторіть запит із тими самими даними.')
  }
  finally { creating.value = false }
}
const addItem = async () => {
  if (adding.value || posting.value || pickerBusy.value || loadingReceipt.value || pendingStorageError.value || editOpen.value || editLocked.value) return
  const activeReceipt = receipt.value
  const product = selectedProduct.value
  const itemQuantity = quantity.value
  const cost = unitCost.value
  if (!activeReceipt || (!pendingAdd.value && (!product || !itemQuantity || !Number.isInteger(itemQuantity) || itemQuantity < 1 || cost === null || !Number.isFinite(cost) || cost < 0 || isPosted.value))) {
    errorMessage.value = 'Оберіть товар і вкажіть додатну кількість та собівартість.'
    return
  }
  if (!pendingAdd.value) {
    if (!product || !itemQuantity || cost === null) return
    if (allocationTotal.value > itemQuantity) { errorMessage.value = 'Сума розподілів не може перевищувати кількість.'; return }
    const allocations = requirements.value.map(item => ({ order_item_id: item.orderItemId, quantity: Number(allocationQuantities.value[item.orderItemId] || 0) })).filter(item => item.quantity > 0)
    pendingAdd.value = createReceiptItemRequest(activeReceipt.id, {
      product_id: product.id,
      quantity: itemQuantity,
      purchase_unit_cost: cost.toFixed(2),
      batch_number: batchNumber.value.trim() || null,
      expiration_date: expirationDate.value || null,
      allocations,
    })
    try {
      // Persist before sending: even a reload during the first attempt must replay this tuple.
      sessionStorage.setItem(receiptItemStorageKey(activeReceipt.id), JSON.stringify(pendingAdd.value))
    }
    catch {
      pendingAdd.value = null
      errorMessage.value = 'Не вдалося зберегти запит у браузері. Позицію не надіслано. Перевірте доступ до сховища та повторіть спробу.'
      return
    }
  }
  const operation = pendingAdd.value
  if (operation.receiptId !== activeReceipt.id) return
  errorMessage.value = ''
  adding.value = true
  const request = receiptLoadRequest
  try {
    const next = await api.addInventoryReceiptItem(operation.receiptId, operation.payload, operation.key) as Receipt
    if (request !== receiptLoadRequest || receiptIdFromRoute.value !== activeReceipt.id || receipt.value?.id !== activeReceipt.id) return
    setReceipt(next)
    sessionStorage.removeItem(receiptItemStorageKey(operation.receiptId))
    pendingAdd.value = null
    addOutcomeUncertain.value = false
    postKey.value = ''
    clearSelectedProduct()
    toast.success('Позицію додано.')
    nextTick(() => picker.value?.$el.focus())
    return true
  }
  catch (cause) {
    // A rejected retry cannot prove that an earlier timed-out attempt did not commit.
    if (isDefiniteInventoryRejection(cause) && !addOutcomeUncertain.value) {
      try {
        sessionStorage.removeItem(receiptItemStorageKey(operation.receiptId))
        pendingAdd.value = null
      }
      catch { addOutcomeUncertain.value = true }
    }
    else addOutcomeUncertain.value = true
    if (request === receiptLoadRequest && receiptIdFromRoute.value === activeReceipt.id) {
      errorMessage.value = inventoryApiErrorMessage(cause, 'Не вдалося додати позицію. Перевірте розподіли та статус замовлення.')
    }
  }
  finally { adding.value = false }
}
const ask = useConfirm()
const canPostDraft = computed(() => canPostInventory.value && !isPosted.value && Boolean(receipt.value?.items.length)
  && !unfinishedItem.value && !addLocked.value && !posting.value && !creating.value && !loadingReceipt.value)
const confirmPosting = () => {
  const draft = receipt.value
  if (!canPostDraft.value || !draft) return
  postError.value = ''
  let paid = false
  return modal.open('inventory.receiptReview', {
    receiptId: draft.id,
    lines: draft.items.map(item => ({
      id: item.id,
      name: postedBalances.value[item.product_id]?.name || item.barcode || `Товар #${item.product_id}`,
      quantity: effectiveQuantity(item),
      total: effectiveValue(item),
    })),
    total: purchaseTotal.value || '0',
    allowPayment: Boolean(draft.revision && draft.record_payment === false && Number(purchaseTotal.value) > 0),
    get posting() { return posting.value },
    get errorMessage() { return postError.value },
  }, {
    signal: receiptDialogs.signal,
    onProgress: payment => { paid = payment },
    beforeResolve: async () => {
      if (!canPostDraft.value || receipt.value !== draft) return true
      const error = await postReceipt(draft, paid)
      if (receipt.value !== draft || isPosted.value) return true
      postError.value = error || 'Не вдалося провести приймання.'
      return false
    },
  })
}
const postReceipt = async (activeReceipt: Receipt, paid: boolean) => {
  if (activeReceipt !== receipt.value || !canPostDraft.value) return
  posting.value = true
  errorMessage.value = ''
  const keyName = `backoffice:inventory:receipt-post:${activeReceipt.id}:${activeReceipt.revision}:${paid}`
  try {
    postKey.value = sessionStorage.getItem(keyName) || createInventoryIdempotencyKey()
    sessionStorage.setItem(keyName, postKey.value)
  }
  catch { posting.value = false; errorMessage.value = 'Не вдалося зберегти безпечний повтор проведення.'; return errorMessage.value }
  const request = receiptLoadRequest
  try {
    const next = await api.postInventoryReceipt(activeReceipt.id, postKey.value, activeReceipt.revision
      ? { expected_revision: activeReceipt.revision, record_payment: paid }
      : undefined)
    notifyInventoryBalanceChanged()
    if (request !== receiptLoadRequest || receiptIdFromRoute.value !== activeReceipt.id || receipt.value?.id !== activeReceipt.id) return
    if (next.status !== 'posted' || Boolean(next.record_payment) !== paid) throw new Error('Server did not confirm posting')
    setReceipt(next)
    sessionStorage.removeItem(keyName)
    toast.success(next.revision ? 'Приймання проведено. Залишки та собівартість товарів оновлено.' : 'Приймання проведено.')
  }
  catch (cause) {
    if (request === receiptLoadRequest && receiptIdFromRoute.value === activeReceipt.id) {
      const status = cause as { statusCode?: number, response?: { status?: number } }
      const message = inventoryApiErrorMessage(cause, 'Не вдалося провести приймання.')
      if ((status?.response?.status ?? status?.statusCode) === 409) {
        try {
          const latest = await api.getInventoryReceipt(activeReceipt.id)
          if (request !== receiptLoadRequest) return false
          setReceipt(latest)
          if (latest.status === 'posted') notifyInventoryBalanceChanged()
        }
        catch {
          return 'Не вдалося оновити приймання. Перезавантажте сторінку.'
        }
      }
      errorMessage.value = message
    }
    return errorMessage.value || false
  }
  finally { posting.value = false }
}

const effectiveQuantity = (item: InventoryReceiptItem) => item.effective_quantity ?? item.quantity
const effectiveCost = (item: InventoryReceiptItem) => item.effective_purchase_unit_cost ?? item.purchase_unit_cost
const effectiveValue = (item: InventoryReceiptItem) => item.effective_purchase_value ?? (effectiveQuantity(item) * Number(effectiveCost(item))).toFixed(2)
const purchaseTotal = computed(() => receipt.value?.effective_purchase_value
  ?? receipt.value?.items.reduce((sum, item) => sum + Number(effectiveValue(item)), 0).toFixed(2))
const totalUnits = computed(() => receipt.value?.items.reduce((sum, item) => sum + effectiveQuantity(item), 0) ?? 0)
const lineTotal = computed(() => quantity.value && Number.isFinite(unitCost.value) && unitCost.value != null
  ? formatMoney(quantity.value * unitCost.value) : '')
const canEditReceipt = computed(() => canPostInventory.value && Number.isInteger(receipt.value?.revision) && !loadingReceipt.value)
const confirmPayment = () => {
  const active = receipt.value
  const day = paymentDate.value
  if (!active?.revision || !canEditReceipt.value || !isPosted.value || active.record_payment
    || posting.value || addLocked.value || !day || !(Number(purchaseTotal.value) > 0)) return
  const body = { payment_date: day, expected_revision: active.revision }
  return ask({
    title: `Оплатити приймання №${active.id}?`,
    message: `У журналі буде створено витрату на ${formatMoney(purchaseTotal.value)} за ${displayDay(day)}. Залишки товарів не зміняться. Підтвердьте, що цю оплату ще не внесено вручну.`,
    confirmLabel: 'Підтвердити оплату',
    onConfirm: async () => {
      if (active !== receipt.value || posting.value || addLocked.value) return false
      const request = receiptLoadRequest
      posting.value = true
      errorMessage.value = ''
      try {
        const next = await api.payInventoryReceipt(active.id, body)
        notifyInventoryBalanceChanged()
        if (request !== receiptLoadRequest || receiptIdFromRoute.value !== active.id) return
        setReceipt(next)
        toast.success('Оплату внесено в журнал.')
      }
      catch (cause) {
        if (request !== receiptLoadRequest) return
        const status = cause as { statusCode?: number, response?: { status?: number } }
        if ((status?.response?.status ?? status?.statusCode) === 409) {
          posting.value = false
          ask.cancel()
          await loadReceipt(active.id)
          if (receiptIdFromRoute.value !== active.id) return
          if (receipt.value?.record_payment) notifyInventoryBalanceChanged()
          errorMessage.value ||= inventoryApiErrorMessage(cause, 'Перевірте оновлені дані приймання.')
          return
        }
        return inventoryApiErrorMessage(cause, 'Не вдалося підтвердити оплату. Повторіть запит.')
      }
      finally { posting.value = false }
    },
  })
}
const onHistoryToggle = (event: Event) => {
  if ((event.target as HTMLDetailsElement).open) void loadHistory()
}
const loadHistory = async (page = 1) => {
  const current = receipt.value
  if (!current?.revision || historyBusy.value) return
  historyBusy.value = true
  historyError.value = ''
  try {
    const result = await api.getInventoryReceiptChanges(current.id, page)
    if (receiptIdFromRoute.value !== current.id) return
    receiptChanges.value = result.items
    historyTotal.value = result.total
    historyPage.value = page
  }
  catch (cause) { historyError.value = inventoryApiErrorMessage(cause, 'Не вдалося завантажити історію.') }
  finally { historyBusy.value = false }
}
const showEditor = async (item: InventoryReceiptItem) => {
  if (editOpen.value) return
  editItem.value = item
  const { signal } = receiptDialogs
  let action: ReceiptEditAction | undefined
  await modal.open('inventory.receiptEdit', {
    item,
    get product() { return postedBalances.value[item.product_id] },
    posted: isPosted.value,
    get pending() { return editing.value },
    get locked() { return Boolean(pendingEdit.value) },
    get error() { return editError.value },
  }, {
    signal,
    onProgress: request => { action = request },
    beforeResolve: async () => {
      if (!action) return false
      if (action.kind === 'retry') await sendEdit()
      else if (action.kind === 'remove') await saveEdit(undefined, true)
      else await saveEdit(action.values)
      return !editOpen.value
    },
  })
  if (!signal.aborted) editItem.value = null
}
const openEdit = (item: InventoryReceiptItem) => {
  if (!canEditReceipt.value || adding.value || posting.value || editLocked.value || pendingAdd.value || pendingStorageError.value) return
  editError.value = ''
  editBaseRevision.value = receipt.value?.revision ?? null
  return showEditor(JSON.parse(JSON.stringify(item)))
}
const restoreEdit = (id: number) => {
  if (typeof window === 'undefined' || !auth.user?.id) return
  try {
    pendingEdit.value = restoreReceiptEdit(sessionStorage.getItem(receiptEditStorageKey(auth.user.id, id)), auth.user.id, id)
    if (pendingEdit.value) void showEditor(pendingEdit.value.item)
  }
  catch { editStorageError.value = true; errorMessage.value = 'Не вдалося відновити коригування. Зміни заблоковано: перевірте збережений запит перед продовженням.' }
}
const sendEdit = async () => {
  const operation = pendingEdit.value
  if (!operation || editing.value || operation.userId !== auth.user?.id || receiptIdFromRoute.value !== operation.receiptId) return
  editing.value = true
  editError.value = ''
  try {
    // A restored or failed request always replays the exact command and key.
    const next = await api.changeInventoryReceiptItem(operation.receiptId, operation.itemId, operation.kind, operation.payload, operation.key)
    if (operation.kind === 'correct') notifyInventoryBalanceChanged()
    sessionStorage.removeItem(receiptEditStorageKey(operation.userId, operation.receiptId))
    pendingEdit.value = null
    if (receiptIdFromRoute.value !== operation.receiptId) return
    setReceipt(next)
    editItem.value = null
    toast.success(operation.kind === 'remove' ? 'Позицію видалено.' : 'Зміни збережено.')
    void loadHistory()
  }
  catch (cause) {
    editError.value = inventoryApiErrorMessage(cause, 'Не вдалося зберегти зміни. Повторіть той самий запит.')
    // The change API replays committed keys before revision/status checks.
    // A 409 for this exact durable command therefore permits reload/re-edit.
    const status = (cause as { statusCode?: number, status?: number, response?: { status?: number } })
    const code = status?.response?.status ?? status?.statusCode ?? status?.status
    if (code === 409 || (firstEditAttempt && isDefiniteInventoryRejection(cause))) {
      try {
        sessionStorage.removeItem(receiptEditStorageKey(operation.userId, operation.receiptId))
        pendingEdit.value = null
        if (code === 409) {
          const next = await api.getInventoryReceipt(operation.receiptId)
          if (receiptIdFromRoute.value === operation.receiptId) setReceipt(next)
          if (next.revision !== operation.payload.expected_revision) {
            editItem.value = null
            errorMessage.value = 'Документ змінено. Перевірте актуальні дані та повторно відкрийте редагування. ' + editError.value
          }
        }
      }
      catch { /* Keep the command locked if browser storage could not clear it. */ }
    }
  }
  finally { editing.value = false; firstEditAttempt = false }
}
let firstEditAttempt = false
const saveEdit = async (values?: { quantity: number, purchase_unit_cost: string, reason: string, allocations?: InventoryReceiptItem['allocations'] }, remove = false) => {
  const current = receipt.value
  const item = editItem.value
  if (!current?.revision || !item || !canEditReceipt.value || editLocked.value || adding.value || posting.value || pendingAdd.value || !auth.user?.id) return
  if (!remove && !values) return
  const kind = remove ? 'remove' : isPosted.value ? 'correct' : 'update'
  if (remove && isPosted.value) return
  const payload: PendingReceiptEdit['payload'] = { expected_revision: editBaseRevision.value ?? current.revision, reason: values?.reason.trim() || (remove ? 'Видалення помилкової позиції' : 'Виправлення даних приймання') }
  if (values) {
    payload.quantity = values.quantity
    payload.purchase_unit_cost = values.purchase_unit_cost
    if (kind === 'update') payload.allocations = (values.allocations ?? item.allocations).map(a => ({ ...a }))
  }
  const operation: PendingReceiptEdit = { userId: auth.user.id, receiptId: current.id, itemId: item.id, kind, key: createInventoryIdempotencyKey(), payload, item: JSON.parse(JSON.stringify(item)) }
  try { sessionStorage.setItem(receiptEditStorageKey(operation.userId, operation.receiptId), JSON.stringify(operation)) }
  catch { editError.value = 'Не вдалося зберегти безпечний повтор. Запит не надіслано.'; return }
  pendingEdit.value = operation
  firstEditAttempt = true
  await sendEdit()
}

watch([reason, comment], () => {
  if (!receipt.value && !receiptIdFromRoute.value) createKey.value = ''
})

onBeforeRouteUpdate(() => !adding.value && !posting.value && !editing.value)
const warnPendingAdd = (event: BeforeUnloadEvent) => {
  if (!addLocked.value) return
  event.preventDefault()
  event.returnValue = ''
}
onBeforeUnmount(() => {
  ++editRestoreGeneration
  receiptDialogs.abort()
  window.removeEventListener('beforeunload', warnPendingAdd)
})

watch(receiptIdFromRoute, async (id) => {
  const restoreRequest = ++editRestoreGeneration
  if (id && receipt.value?.id === id) return
  pickerBusy.value = false
  ++receiptLoadRequest
  pendingAdd.value = null
  pendingStorageError.value = false
  addOutcomeUncertain.value = false
  if (id && typeof window !== 'undefined') {
    try {
      pendingAdd.value = restoreReceiptItemRequest(sessionStorage, id)
      addOutcomeUncertain.value = Boolean(pendingAdd.value)
      if (pendingAdd.value) {
        const payload = pendingAdd.value.payload
        quantity.value = payload.quantity
        unitCost.value = Number(payload.purchase_unit_cost)
        batchNumber.value = payload.batch_number || ''
        expirationDate.value = payload.expiration_date || ''
        allocationQuantities.value = Object.fromEntries(payload.allocations.map(item => [item.order_item_id, item.quantity]))
      }
    }
    catch {
      pendingStorageError.value = true
      errorMessage.value = 'Не вдалося відновити попередній запит. Нове додавання заблоковано, щоб не подвоїти кількість.'
    }
  }
  createKey.value = ''
  postError.value = ''
  paymentDate.value = kyivDay.format(new Date())
  postKey.value = ''
  ask.cancel()
  receiptDialogs.abort()
  receiptDialogs = new AbortController()
  editItem.value = null
  pendingEdit.value = null
  editStorageError.value = false
  receiptChanges.value = []
  historyPage.value = 1
  historyTotal.value = 0
  postedBalances.value = {}
  // Keep the warehouse selection when creating its draft.
  if (!receipt.value || receipt.value.id !== id) selectedProduct.value = null
  ++productLookupRequest
  if (!pendingAdd.value) resetLine()
  if (!id) {
    receipt.value = null
    initialReason.value = defaultReason()
    reason.value = initialReason.value
    comment.value = ''
    loadingReceipt.value = false
    return
  }
  receipt.value = null
  await loadReceipt(id)
  if (restoreRequest !== editRestoreGeneration || receiptIdFromRoute.value !== id) return
  restoreEdit(id)
  if (pendingStorageError.value) errorMessage.value = 'Не вдалося відновити попередній запит. Нове додавання заблоковано, щоб не подвоїти кількість.'
}, { immediate: true })

onMounted(async () => {
  window.addEventListener('beforeunload', warnPendingAdd)
  if (!receiptIdFromRoute.value) {
    try {
      const raw = sessionStorage.getItem(createStorageKey)
      if (raw) {
        const value = JSON.parse(raw)
        if (typeof value.key !== 'string' || !value.key || typeof value.payload?.reason !== 'string') throw new Error('Invalid stored draft')
        pendingCreate.value = value
        createOutcomeUncertain.value = true
        reason.value = value.payload.reason
        comment.value = value.payload.comment || ''
      }
    }
    catch { errorMessage.value = 'Не вдалося відновити запит створення чернетки. Перевірте попередню приймання перед новим запитом.'; creating.value = true }
  }
  if (!receiptIdFromRoute.value && routeProductId.value) {
    loadingPrefill.value = true
    const productId = routeProductId.value
    const request = ++productLookupRequest
    try {
      const inventoryProduct = await api.getInventoryProduct(productId)
      if (request === productLookupRequest && routeProductId.value === productId && !receiptIdFromRoute.value) selectProduct(inventoryProduct)
    }
    catch { /* Scanner or product search remains available if the prefilled product is unavailable. */ }
    finally { loadingPrefill.value = false }
  }
})
</script>

<template>
  <div class="inventory-page space-y-3 sm:space-y-4" :class="{ 'receipt-docked max-md:flex max-md:flex-col max-md:max-h-full': dockDraftTotal }">
    <div class="receipt-content space-y-3 sm:space-y-4" :class="{ 'max-md:overflow-y-auto': dockDraftTotal }">
      <header><div class="flex min-w-0 items-center gap-1"><h1 class="flex items-center gap-2 text-2xl font-semibold text-ui-primary sm:text-3xl"><ArrowDownTrayIcon class="h-6 w-6 shrink-0" aria-hidden="true" />Приймання товару</h1><BaseFieldHelp :text="isPosted ? 'Перевірте оплату та позиції. Виправлення зберігаються в історії змін.' : 'Знайдіть товар, вкажіть кількість і закупівельну вартість.'" label="Про сторінку" /></div></header>
      <InventorySectionNav />
      <InventoryUnsavedChangesGuard :dirty="hasUnsavedChanges" :busy="adding || creating || posting || pickerBusy || editing" :document-id="receipt?.id" guard-document-changes />
      <NuxtLink v-if="receiptIdFromRoute" to="/inventory/receiving" class="inline-flex min-h-11 items-center font-medium text-ui-accent hover:underline"><ArrowLeftIcon class="mr-2 h-4 w-4" aria-hidden="true" />До списку приймань</NuxtLink>
      <BaseLoader v-if="loadingReceipt" inline size="sm" label="Завантаження приймання…" />
      <div v-if="errorMessage" role="alert" class="ui-status-danger rounded-2xl p-4 text-sm">{{ errorMessage }} <BaseButton v-if="receiptIdFromRoute && !adding" variant="neutral" size="sm" :icon="ArrowPathIcon" :disabled="loadingReceipt || posting" @click="loadReceipt()">Повторити</BaseButton></div>
      <div v-if="pendingAdd && !adding" role="alert" class="ui-status-warning p-4 text-sm">Результат додавання невідомий або потребує звірки. Товар {{ pendingAdd.payload.product_id || pendingAdd.payload.barcode }} · {{ pendingAdd.payload.quantity }} од. Повторіть цю саму позицію перед редагуванням або новим скануванням.<BaseButton variant="neutral" size="sm" :icon="ArrowPathIcon" :disabled="loadingReceipt || !receipt" @click="addItem">Повторити додавання</BaseButton></div>
      <template v-if="!receipt && !receiptIdFromRoute && !loadingReceipt">
        <BaseCard variant="surface" padding="sm" class="receipt-sticky sticky top-[4.5rem] z-10 space-y-3 has-[details[open]]:static xl:top-0">
          <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div class="min-w-0">
              <h2 class="text-lg font-semibold text-ui-primary">Нове приймання</h2>
              <p class="break-words text-sm text-ui-secondary">{{ selectedProduct?.name || reason }}</p>
            </div>
            <BaseButton variant="primary" size="lg" :icon="pendingCreate ? ArrowPathIcon : DocumentPlusIcon" :loading="creating || loadingPrefill" :disabled="!reason.trim() || loadingPrefill" @click="createReceipt">
              {{ pendingCreate ? 'Повторити створення без дублювання' : 'Створити чернетку' }}
            </BaseButton>
          </div>
          <details class="group">
            <summary class="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ui-secondary"><ChevronRightIcon class="h-4 w-4 group-open:rotate-90" aria-hidden="true" />Назва та коментар</summary>
            <div class="grid gap-3 md:grid-cols-2">
              <BaseInput v-model="reason" :disabled="creating || !!pendingCreate" label="Назва поставки" hint="Назва поставки допоможе знайти приймання у списку." required maxlength="255">
                <template #icon><DocumentTextIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
              </BaseInput>
              <BaseTextarea v-model="comment" :disabled="creating || !!pendingCreate" label="Коментар" :rows="2" maxlength="2000">
                <template #icon><ChatBubbleBottomCenterTextIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
              </BaseTextarea>
            </div>
          </details>
        </BaseCard>
        <InventoryReceiptList />
      </template>
      <template v-if="receipt">
        <BaseCard v-if="isPosted" as="section" variant="surface" padding="sm" aria-label="Підсумок приймання"
          class="grid gap-3 lg:grid-cols-2 lg:items-center lg:gap-4">
          <div class="min-w-0 space-y-2">
            <div class="flex flex-wrap items-center gap-2">
              <BaseBadge tone="success">Проведено</BaseBadge>
              <span class="text-sm text-ui-secondary">Приймання #{{ receipt.id }} · {{ formatDateTime(receipt.posted_at) }}</span>
            </div>
            <h2 class="break-words font-semibold text-ui-primary">{{ receipt.reason }}</h2>
            <div>
              <p class="text-sm text-ui-secondary">Загальна закупівля</p>
              <div class="flex flex-wrap items-center gap-2" role="status">
                <strong class="break-all text-2xl tabular-nums text-ui-primary">{{ formatMoney(purchaseTotal) }}</strong>
                <BaseBadge v-if="Number(purchaseTotal) === 0" tone="neutral">До сплати 0 грн</BaseBadge>
                <BaseBadge v-else-if="receipt.record_payment" tone="success">Оплачено {{ receipt.payment_date ? displayDay(receipt.payment_date) : '' }}</BaseBadge>
                <BaseBadge v-else-if="receipt.record_payment === false" tone="warning">Оплату не відмічено</BaseBadge>
                <BaseBadge v-else tone="neutral">Статус оплати невідомий</BaseBadge>
              </div>
            </div>
          </div>
          <div v-if="receipt.record_payment" class="space-y-2 text-sm text-ui-secondary">
            <p>{{ Number(purchaseTotal) > 0 ? `Витрата в журналі · ${formatMoney(purchaseTotal)}.` : 'Витрату в журналі скасовано.' }}</p>
            <p>Коригування приймання автоматично змінить суму в журналі.</p>
          </div>
          <div v-else-if="canPostInventory && receipt.record_payment === false && receipt.revision && Number(purchaseTotal) > 0"
            class="min-w-0 space-y-2">
            <div class="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
              <BaseCalendar v-model="paymentDate" label="Дата оплати" :min="postingDay" :max="kyivDay.format(new Date())"
                required :disabled="posting || addLocked" />
              <BaseButton variant="primary" :icon="BanknotesIcon" class="min-h-11" :loading="posting"
                :disabled="!canEditReceipt || posting || addLocked || !paymentDate || paymentDate < postingDay || paymentDate > kyivDay.format(new Date())"
                @click="confirmPayment">
                Позначити оплаченим
              </BaseButton>
            </div>
            <p class="text-xs text-ui-secondary">Якщо оплату вже внесено вручну в журнал, не додавайте її повторно.</p>
          </div>
        </BaseCard>
        <BaseCard v-if="!isPosted" variant="surface" padding="sm" class="space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="min-w-0 break-words font-semibold text-ui-primary">{{ receipt.reason }}</h2>
            <BaseBadge tone="neutral">Чернетка #{{ receipt.id }}</BaseBadge>
          </div>
          <p v-if="!canPostInventory" class="text-sm text-ui-secondary">Передайте чернетку адміністратору для проведення.</p>
          <BaseButton ref="picker" variant="primary" size="lg" block :icon="MagnifyingGlassIcon"
            :disabled="addLocked || posting || loadingReceipt || pickerBusy" @click="searchProducts">
            Знайти / сканувати товар
          </BaseButton>
          <form v-if="selectedProduct && !pendingAdd" class="space-y-3" @submit.prevent="addItem">
            <fieldset :disabled="addLocked || posting || pickerBusy" class="min-w-0 space-y-3">
              <InventoryProductCard :product="selectedProduct" compact :show-stock="false" :framed="false">
                <template #actions>
                  <BaseButton variant="neutral" size="lg" icon-only :icon="XMarkIcon"
                    aria-label="Скасувати позицію" title="Скасувати позицію" @click="cancelLine" />
                </template>
              </InventoryProductCard>
              <div ref="quantityFields" class="inventory-receipt-quantity-fields grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 sm:grid-cols-2">
                <BaseInput v-model.number="quantity" type="number" min="1" step="1" label="Кількість" inputmode="numeric" required
                  label-content-class="inline-flex items-center gap-1 sm:gap-2">
                  <template #icon><CubeIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
                </BaseInput>
                <BaseInput v-model.number="unitCost" type="number" min="0" step="0.01" label="Закупівля, грн/од." aria-label="Закупівля, грн/од. (Закупівельна вартість за одиницю, грн)" inputmode="decimal" required
                  label-content-class="inline-flex items-center gap-1 sm:gap-2">
                  <template #icon><BanknotesIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
                </BaseInput>
              </div>
              <details class="group">
                <summary class="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ui-secondary">
                  <ChevronRightIcon class="h-4 w-4 group-open:rotate-90" aria-hidden="true" />Партія та термін придатності
                </summary>
                <div class="grid gap-3 sm:grid-cols-2">
                  <BaseInput v-model="batchNumber" label="Партія" maxlength="100">
                    <template #icon><TagIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
                  </BaseInput>
                  <BaseInput v-model="expirationDate" type="date" label="Термін придатності">
                    <template #icon><CalendarDaysIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
                  </BaseInput>
                </div>
              </details>
              <fieldset v-if="requirements.length" class="min-w-0 space-y-2 rounded-xl border border-ui p-4">
                <legend class="px-1 text-sm font-medium">Розподіл на замовлені позиції (необов'язково)</legend>
                <BaseInput v-for="requirement in requirements" :key="requirement.orderItemId"
                  v-model.number="allocationQuantities[requirement.orderItemId]" type="number" inputmode="numeric"
                  min="0" :max="requirement.quantity" step="1" aria-label="Кількість розподілу"
                  :label="`Позиція замовлення #${requirement.orderItemId} · залишок ${requirement.quantity}`"
                  field-class="base-field grid grid-cols-[minmax(0,1fr)_5rem] items-center gap-2 text-sm sm:grid-cols-[1fr_10rem]">
                  <template #icon><ShoppingBagIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
                </BaseInput>
                <p class="text-xs text-ui-muted">Розподілено: {{ allocationTotal }} з {{ quantity || 0 }}</p>
              </fieldset>
            </fieldset>
            <BaseButton variant="primary" type="submit" aria-label="Додати до приймання" size="lg" :icon="PlusIcon" class="w-full sm:w-auto" :loading="adding" :disabled="posting || addLocked || pickerBusy">
              Додати<span v-if="lineTotal"> · {{ lineTotal }}</span>
            </BaseButton>
          </form>
        </BaseCard>
        <template v-if="receipt.items.length">
          <h2 class="text-lg font-semibold text-ui-primary">Позиції · {{ receipt.items.length }}</h2>
          <div class="grid gap-2 md:hidden" aria-label="Позиції приймання">
            <BaseCard v-for="item in receipt.items" :key="item.id" padding="sm">
              <InventoryProductCard v-if="postedBalances[item.product_id]" :product="postedBalances[item.product_id]!" compact :framed="false" :show-stock="isPosted" />
              <p v-else><ProductPreviewLink :product-id="item.product_id" :name="`Товар #${item.product_id}`" /> · {{ item.barcode || 'Без штрихкоду' }}</p>
              <div class="mt-2 flex flex-wrap items-center gap-2 tabular-nums">
                <span class="text-sm text-ui-secondary">{{ effectiveQuantity(item) }} × {{ formatMoney(effectiveCost(item)) }}</span>
                <strong class="ml-auto">{{ formatMoney(effectiveValue(item)) }}</strong>
                <BaseButton v-if="canEditReceipt" :variant="isPosted ? 'warning' : 'info'" size="lg" icon-only
                  :icon="isPosted ? AdjustmentsHorizontalIcon : PencilSquareIcon"
                  :aria-label="isPosted ? 'Коригувати' : 'Редагувати'" :title="isPosted ? 'Коригувати' : 'Редагувати'"
                  :disabled="addLocked || posting" @click="openEdit(item)" />
              </div>
              <p v-if="item.last_correction_id" class="mt-2 text-xs text-ui-accent">Скориговано · оригінал: {{ item.quantity }} од. × {{ item.purchase_unit_cost }} грн</p>
              <p v-if="item.batch_number || item.expiration_date" class="text-xs text-ui-secondary">
                {{ item.batch_number }} {{ item.expiration_date ? displayDay(item.expiration_date) : '' }}
              </p>
              <p v-if="item.allocations.length" class="text-xs text-ui-secondary">Замовлення · {{ item.allocations.map(a => `#${a.order_item_id} × ${a.quantity}`).join(', ') }}</p>
            </BaseCard>
          </div>
          <BaseTable wrapper-class="hidden md:block" caption="Позиції приймання" min-width="40rem">
            <template #head>
              <tr><th>Товар</th><th>Кількість</th><th>Закупівля / од.</th><th>Сума</th><th v-if="canEditReceipt">Дії</th></tr>
            </template>
            <tr v-for="item in receipt.items" :key="item.id">
              <td class="min-w-[14rem] max-w-md whitespace-normal">
                <InventoryProductCard v-if="postedBalances[item.product_id]" :product="postedBalances[item.product_id]!" compact :framed="false" :show-stock="isPosted" />
                <ProductPreviewLink v-else :product-id="item.product_id" :name="item.barcode || `Товар #${item.product_id}`" thumbnail />
                <p v-if="item.batch_number || item.expiration_date" class="text-xs text-ui-secondary">
                  {{ item.batch_number }} {{ item.expiration_date ? displayDay(item.expiration_date) : '' }}
                </p>
                <p v-if="item.allocations.length" class="text-xs text-ui-secondary">Замовлення · {{ item.allocations.map(a => `#${a.order_item_id} × ${a.quantity}`).join(', ') }}</p>
              </td>
              <td class="font-semibold whitespace-nowrap">{{ effectiveQuantity(item) }} од.<p v-if="item.last_correction_id" class="text-xs font-normal text-ui-accent">Скориговано</p></td>
              <td class="whitespace-nowrap">{{ formatMoney(effectiveCost(item)) }}</td>
              <td class="font-semibold whitespace-nowrap">{{ formatMoney(effectiveValue(item)) }}</td>
              <td v-if="canEditReceipt">
                <BaseButton :variant="isPosted ? 'warning' : 'info'" :icon="isPosted ? AdjustmentsHorizontalIcon : PencilSquareIcon"
                  class="min-h-11" :disabled="addLocked || posting" @click="openEdit(item)">
                  {{ isPosted ? 'Коригувати' : 'Редагувати' }}
                </BaseButton>
              </td>
            </tr>
          </BaseTable>
        </template>
        <div v-if="isPosted" class="text-sm text-ui-secondary">
          <span class="font-medium">Підсумок проведення</span>
          <p>Оприбутковано {{ totalUnits }} од. Виконано розподілів на замовлення: {{ receipt.items.reduce((sum, item) => sum + item.allocations.length, 0) }}.</p>
        </div>
      </template>
      <div v-if="pendingEdit && !editOpen" role="alert" class="ui-status-warning rounded-xl p-3 text-sm">Є незавершений запит зміни. Нові операції з цим прийманням заблоковано до звірки.<BaseButton variant="warning" :icon="ArrowPathIcon" class="mt-2 min-h-11" block @click="showEditor(pendingEdit.item)">Перевірити / повторити запит</BaseButton></div>
      <details v-if="receipt?.revision && (isPosted || receipt.items.length)" :key="receipt.id" class="group space-y-3" aria-label="Історія змін приймання" @toggle="onHistoryToggle">
        <summary class="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ui-secondary"><ChevronRightIcon class="h-4 w-4 group-open:rotate-90" aria-hidden="true" />Історія змін · версія {{ receipt.revision }}</summary>
        <div class="flex flex-wrap items-center justify-between gap-2"><BaseButton variant="info" :icon="ArrowPathIcon" class="min-h-11" :loading="historyBusy" @click="loadHistory()">Оновити історію</BaseButton></div>
        <p v-if="historyError" role="alert" class="text-sm text-ui-danger">{{ historyError }}</p>
        <p v-if="!receiptChanges.length && !historyBusy && !historyError" class="text-sm text-ui-secondary">Змін ще немає.</p>
        <article v-for="change in receiptChanges" :key="change.id" class="rounded-xl bg-ui-surface p-3 text-sm"><p class="font-semibold">{{ change.operation === 'posted_correction' ? 'Коригування' : change.operation === 'draft_delete' ? 'Видалення' : 'Редагування' }} · позиція #{{ change.target_item_id }}</p><p>{{ change.reason }}</p><p class="text-ui-secondary">{{ change.created_at }} · користувач #{{ change.actor_id }} · залишок {{ change.on_hand_delta > 0 ? '+' : '' }}{{ change.on_hand_delta }} од. · сума {{ change.purchase_value_delta }} грн</p></article>
        <div v-if="historyTotal > 20" class="flex items-center justify-between"><BaseButton variant="neutral" :icon="ChevronLeftIcon" :disabled="historyBusy || historyPage <= 1" @click="loadHistory(historyPage - 1)">Назад</BaseButton><span>{{ historyPage }} / {{ Math.ceil(historyTotal / 20) }}</span><BaseButton variant="secondary" :disabled="historyBusy || historyPage * 20 >= historyTotal" @click="loadHistory(historyPage + 1)">Далі<ChevronRightIcon class="h-4 w-4" aria-hidden="true" /></BaseButton></div>
      </details>
    </div>
    <BaseCard v-if="showDraftTotal" variant="surface" padding="sm"
      class="receipt-sticky shrink-0 md:sticky md:bottom-[calc(0.5rem+env(safe-area-inset-bottom))] md:z-10 flex flex-wrap items-center justify-between gap-2 md:shadow-lg">
      <div class="min-w-0">
        <p class="text-xs text-ui-secondary">{{ selectedProduct ? 'У чернетці' : 'Разом' }} · {{ totalUnits }} шт.</p>
        <strong class="text-lg tabular-nums text-ui-primary">{{ formatMoney(purchaseTotal) }}</strong>
      </div>
      <BaseButton v-if="canPostInventory" variant="primary" :icon="ClipboardDocumentCheckIcon" class="min-h-11 max-[359px]:w-full" :disabled="!canPostDraft" :loading="posting" @click="confirmPosting">
        Прийняти товари
      </BaseButton>
      <p v-if="canPostInventory && selectedProduct && !pendingAdd" class="w-full text-xs text-ui-secondary">Спершу додайте або скасуйте позицію.</p>
    </BaseCard>
  </div>
</template>
