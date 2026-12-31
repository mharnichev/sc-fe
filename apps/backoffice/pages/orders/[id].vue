<script setup lang="ts">
import { useCommerceDialog } from '~/components/modals/commerce/useCommerceDialog'
import { orderPaymentMethodLabel } from '~/utils/orderSales'
import { productDisplayImages } from '~/utils/productImages'
import { ArrowLeftIcon, ArrowPathIcon, ChevronDownIcon, ShoppingBagIcon, UserIcon, TruckIcon, CreditCardIcon, DocumentTextIcon, Cog6ToothIcon, ArrowUturnLeftIcon, ChartBarIcon, ClipboardDocumentListIcon, PlusIcon, PhotoIcon } from '@heroicons/vue/24/outline'
import OrderMasterMono from '~/components/orders/OrderMasterMono.vue'
import OrderMasterMonoRefund from '~/components/orders/OrderMasterMonoRefund.vue'
import OrderQrMock from '~/components/orders/OrderQrMock.vue'
import OrderShopCarrierReturns from '~/components/orders/OrderShopCarrierReturns.vue'
import OrderShopNPDirectReturn from '~/components/orders/OrderShopNPDirectReturn.vue'
import OrderShopNPReturns from '~/components/orders/OrderShopNPReturns.vue'
import OrderShipments from '~/components/orders/OrderShipments.vue'
import FiscalReportsMock from '~/components/orders/FiscalReportsMock.vue'
import OrderReturnsMock from '~/components/orders/OrderReturnsMock.vue'
import OrderEttnMock from '~/components/orders/OrderEttnMock.vue'
import OrderFiscalMock from '~/components/orders/OrderFiscalMock.vue'
import OrderProjections from '~/components/orders/OrderProjections.vue'
import OrderCancellation from '~/components/orders/OrderCancellation.vue'
import OrderShopOperations from '~/components/orders/OrderShopOperations.vue'
import OrderShopMonoCancellation from '~/components/orders/OrderShopMonoCancellation.vue'
import OrderShopPayments from '~/components/orders/OrderShopPayments.vue'
import OrderShopPaymentResolution from '~/components/orders/OrderShopPaymentResolution.vue'
import OrderShopDirectRefund from '~/components/orders/OrderShopDirectRefund.vue'
import OrderShopExternalFiscalReconciliation from '~/components/orders/OrderShopExternalFiscalReconciliation.vue'
import OrderShopExternalReceipt from '~/components/orders/OrderShopExternalReceipt.vue'
import OrderShopCheckboxFiscal from '~/components/orders/OrderShopCheckboxFiscal.vue'
import OrderShopCheckboxReturns from '~/components/orders/OrderShopCheckboxReturns.vue'
import ShopCheckboxReports from '~/components/orders/ShopCheckboxReports.vue'
import OrderShopFiscal from '~/components/orders/OrderShopFiscal.vue'
import OrderShopReturns from '~/components/orders/OrderShopReturns.vue'
import ShopFiscalReports from '~/components/orders/ShopFiscalReports.vue'
import type { ExternalFiscalReport } from '~/utils/shopFiscal'
import { isShopCarrierReturnShipment, shopFiscalUsesCanonicalPanel } from '~/utils/shopFiscal'
import { orderUsesNovaPoshta } from '~/utils/shipmentStatus'
import { orderAmountMinor, orderStatusOptions } from '~/utils/orderSales'
import type { OrderPaymentCommand, OrderHandoverCommand, PreliminaryOrderDocument, OrderCancellationState } from '~/composables/useBackofficeApi'
import { procurementStatusLabel } from '~/utils/inventory'

const route = useRoute()
const api = useBackofficeApi()
const assetUrl = useAssetUrl()
const productImages = ref<Record<number, string[]>>({})
const failedProductImages = ref<Record<number, Set<string>>>({})
const auth = useAuthStore()
const { isBarber } = useBackofficeAccess()
const toast = useBaseToastNotification()
const { apiErrorMessage, formatDateTime, formatMoney } = useBookingFormatting()

const legacyShipmentOrder = computed(() => order.value ? { ...order.value, shipments: (order.value.shipments || []).filter(shipment => !isShopCarrierReturnShipment(shipment)) } : null)
const usesShopFiscal = computed(() => !!order.value && shopFiscalUsesCanonicalPanel(order.value))
const fiscalProfiles = ['checkbox', 'mono_checkbox_external', 'local_mock', 'unavailable'] as const
type FiscalProfile = typeof fiscalProfiles[number]
const shopFiscalProfile = ref<FiscalProfile | null>(null)
const fiscalProfileError = ref(''), fiscalProfileLoading = ref(false)
const externalFiscalReport = shallowRef<ExternalFiscalReport | null>(null)
const directRefundActive = ref(false)
const usesExternalReceipt = computed(() => shopFiscalProfile.value === 'mono_checkbox_external')
const usesCheckbox = computed(() => usesShopFiscal.value && shopFiscalProfile.value === 'checkbox')
const usesUnpaidReturnFlow = computed(() => usesShopFiscal.value && ['cod', 'cashOnDelivery', 'cardOnDelivery', 'cash_on_delivery', 'card_on_delivery']
  .includes(order.value?.payment_method || ''))
const fiscalProfileReady = computed(() => !usesShopFiscal.value || (shopFiscalProfile.value !== null && !fiscalProfileLoading.value && !fiscalProfileError.value))
const canManagePosRefund = computed(() => !isBarber.value && (auth.user?.is_superuser
  || (auth.user?.can_manage_fiscal_settings && auth.user?.can_fiscalize_returns)))
const isPosSale = computed(() => order.value?.channel === 'backoffice_pos')
const legacyQrOwnsSale = ref(false)
const masterMonoSelected = ref(false), masterMonoReady = ref(false), masterMonoBusy = ref(false), masterMonoHandoverAllowed = ref(false)
const qrOwnsSale = computed(() => legacyQrOwnsSale.value || (isBarber.value && (masterMonoSelected.value || (isPosSale.value && !masterMonoReady.value))))
watch(masterMonoSelected, value => { if (value) legacyQrOwnsSale.value = false }, { flush: 'sync' })
const ettnOwner = ref<'sc_manual' | 'checkbox_ettn' | null>(null)
watch(() => route.params.id, () => { ettnOwner.value = null; legacyQrOwnsSale.value = false; masterMonoSelected.value = false; masterMonoReady.value = false; masterMonoBusy.value = false; masterMonoHandoverAllowed.value = false })
const orderId = computed(() => route.params.id as string)
let orderContext = 0
watch([orderId, () => auth.user?.id], () => { orderContext++ }, { flush: 'sync' })
onBeforeUnmount(() => { orderContext++ })

const {
  data: order,
  pending,
  error,
} = await useAsyncData(
  () => `backoffice-order-${orderId.value}`,
  () => api.getOrder(orderId.value),
  { watch: [orderId] },
)

const {
  data: fulfillment,
  error: fulfillmentError,
} = await useAsyncData(
  () => `backoffice-order-fulfillment-${orderId.value}`,
  () => api.getOrderFulfillment(orderId.value),
  { watch: [orderId] },
)

const StatusDialog = useCommerceDialog('order.status')
const StatusContent = StatusDialog.Content
const statusDraft = ref('')
const statusPending = ref(false)
const statusError = ref('')

const statusLocked = computed(() => !!order.value && (order.value.archived || order.value.status === 'cancelled' ||
  (!!order.value.channel && order.value.status === 'completed')))
const cancellation = ref<InstanceType<typeof OrderCancellation> | null>(null)
const statusOptions = computed(() => orderStatusOptions(!!order.value && !order.value.channel)
  .filter(option => option.value !== 'cancelled' || cancellation.value?.canCancel)
  .map(option => option.value === 'cancelled' ? { ...option, label: 'Відмова' } : option))
const archived = computed(() => order.value?.archived || order.value?.status === 'cancelled')
const paymentDetails = ref<HTMLDetailsElement | null>(null)
const orderHeading = ref<HTMLHeadingElement | null>(null)

const openPaymentDetails = async () => {
  const details = paymentDetails.value
  if (!details) return
  details.open = true
  await nextTick()
  details.querySelector('summary')?.focus()
}

const statusLabels = { pending: 'Очікує', confirmed: 'Підтверджено', paid: 'Оплачено', completed: 'Завершено', cancelled: 'Скасовано' } as Record<string, string>

const statusTones = {
  pending: 'warning',
  confirmed: 'info',
  paid: 'success',
  completed: 'success',
  cancelled: 'danger',
} as const

const displayValue = (value?: string | number | null) => {
  if (value === null || value === undefined || value === '') return '—'
  return String(value)
}

const snapshotMoney = (value?: string | number | null) =>
  value === null || value === undefined ? 'Недоступно' : formatMoney(value)

const snapshotValue = (value?: string | number | null) =>
  value === null || value === undefined || value === '' ? 'Недоступно' : String(value)

const fullCustomerName = computed(() => {
  if (!order.value) return '—'
  const fromParts = [order.value.first_name, order.value.last_name].filter(Boolean).join(' ')
  return fromParts || order.value.customer_name || '—'
})

const shippingRows = computed(() => {
  const item = order.value
  if (!item) return []
  return [
    { label: 'Перевізник', value: item.shipping_company === 'novaPost' ? 'Нова пошта' : item.shipping_company },
    { label: 'Метод', value: item.shipping_method === 'warehouse' ? 'У відділення' : item.shipping_method },
    { label: 'Область', value: item.shipping_area },
    { label: 'Місто', value: item.shipping_city },
    { label: 'Відділення', value: item.shipping_warehouse_number },
    { label: 'Вулиця', value: item.shipping_street },
    { label: 'Будинок', value: item.building_number },
    { label: 'Квартира', value: item.shipping_apartment },
    { label: 'Адреса доставки', value: item.delivery_address },
    { label: 'ТТН', value: item.tracking_number },
    { label: 'Settlement ref', value: item.shipping_settlement_ref },
    { label: 'City ref', value: item.shipping_city_ref },
    { label: 'Warehouse ref', value: item.shipping_warehouse_ref },
    { label: 'Street ref', value: item.shipping_street_ref },
  ]
})

const visibleShippingRows = computed(() => shippingRows.value.slice(0, 10).filter(row => row.value !== null && row.value !== undefined && row.value !== ''))
const technicalShippingRows = computed(() => shippingRows.value.slice(10).filter(row => row.value))

const syncRows = computed(() => {
  const item = order.value
  if (!item) return []
  return [
    { label: 'Метод оплати', value: orderPaymentMethodLabel(item) },
    { label: 'External ID', value: item.external_id },
    { label: 'Sync status', value: item.external_sync_status },
    { label: 'Sync error', value: item.external_sync_error },
  ]
})

const shippingPayloadEntries = computed(() => {
  const payload = order.value?.shipping_payload_json
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return []
  return Object.entries(payload)
})

const orderItems = computed(() => {
  const currentFulfillment = fulfillment.value
  if (currentFulfillment?.id != null && String(currentFulfillment.id) !== orderId.value) return order.value?.items || []
  return currentFulfillment?.items || order.value?.items || []
})
const previewItemId = ref<number | null>(null)
watch(orderId, () => { previewItemId.value = null })
const orderItemPhotos = computed(() => {
  const snapshots = new Map(order.value?.items.map(item => [item.id, item.product_image_url]))
  return orderItems.value.map(item => {
    const snapshot = [item.product_image_url, snapshots.get(item.id)]
      .map(url => assetUrl(url?.trim()))
      .find(url => url && !failedProductImages.value[item.id]?.has(url))
    return { item, snapshot }
  })
})
const missingProductIds = computed(() => [...new Set(orderItemPhotos.value
  .filter(({ snapshot }) => !snapshot)
  .map(({ item }) => item.product_id))])
const visibleOrderItems = computed(() => orderItemPhotos.value.map(({ item, snapshot }) => {
  const photo = snapshot || productImages.value[item.product_id]
    ?.map(url => assetUrl(url))
    .find(url => url && !failedProductImages.value[item.id]?.has(url))
  return { item, photo }
}))
const markPhotoFailed = (id: number, url: string) => {
  failedProductImages.value[id] ??= new Set()
  failedProductImages.value[id].add(url)
}

let requestedProductImages = new Set<number>()
watch([orderId, () => auth.user?.id, isBarber, isPosSale], () => {
  requestedProductImages = new Set()
  productImages.value = {}
  failedProductImages.value = {}
}, { flush: 'sync' })

// Optional catalog photos must not delay the order or its actions.
watch([orderId, () => order.value?.id, () => auth.user?.id, isBarber, isPosSale, () => missingProductIds.value.join(',')], async () => {
  if (!import.meta.client || String(order.value?.id) !== orderId.value || (isBarber.value && !isPosSale.value)) return
  const requests = requestedProductImages
  const generation = orderContext
  const current = () => requests === requestedProductImages && generation === orderContext
  const ids = missingProductIds.value.filter(id => !requests.has(id))
  ids.forEach(id => requests.add(id))
  for (let index = 0; index < ids.length && current(); index += 4) {
    await Promise.all(ids.slice(index, index + 4).map(async id => {
      try {
        const photos = productDisplayImages(await api.getProduct(id))
        if (current() && photos.length) productImages.value[id] = photos
      }
      catch { /* Catalog failures use the photo placeholder. */ }
    }))
  }
}, { immediate: true })

const hasOutstandingProcurement = computed(() => orderItems.value.some(item =>
  item.quantity_to_order > item.quantity_received_for_order,
) || false)

const documentPrintPending = ref(false)
const preliminaryCommand = useOrderSalesCommand<{ expected_revision: number }>('preliminary-document', orderId)
const documentPending = computed(() => documentPrintPending.value || preliminaryCommand.busy.value)
const documentError = ref('')
const pendingDocumentWindows = new Set<Window>()
const closePendingDocuments = () => {
  pendingDocumentWindows.forEach(preview => preview.close())
  pendingDocumentWindows.clear()
}
watch([orderId, () => auth.user?.id], () => {
  closePendingDocuments(); documentPrintPending.value = false; documentError.value = ''
  StatusDialog.dismiss(); statusPending.value = false; statusError.value = ''
}, { flush: 'sync' })
onBeforeUnmount(closePendingDocuments)
const createDocument = async () => {
  if (!order.value || documentPending.value || !order.value.revision) return
  const generation = orderContext, id = order.value.id
  documentError.value = ''
  await preliminaryCommand.execute({ expected_revision: order.value.revision },
    (body, key) => api.createOrderPreliminaryDocument(id, body.expected_revision, key),
    async () => { if (generation !== orderContext) return; preliminaryCommand.clear(); await reloadSales() })
  if (generation !== orderContext) return
  documentError.value = preliminaryCommand.error.value
  if (!preliminaryCommand.intent.value && preliminaryCommand.error.value) await reloadSales()
}
const openDocument = async (document: PreliminaryOrderDocument) => {
  if (!order.value || documentPending.value) return
  const generation = orderContext, id = order.value.id
  const preview = window.open('about:blank', '_blank')
  if (!preview) { documentError.value = 'Дозвольте відкриття вікна документа.'; return }
  preview.opener = null
  pendingDocumentWindows.add(preview)
  documentPrintPending.value = true
  documentError.value = ''
  try {
    const html = await api.getOrderPreliminaryDocumentHtml(id, document.id)
    if (generation !== orderContext) { preview.close(); return }
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }))
    preview.location.replace(url)
    window.setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
  catch (err: unknown) { preview.close(); if (generation === orderContext) documentError.value = apiErrorMessage(err, 'Не вдалося відкрити документ.') }
  finally { pendingDocumentWindows.delete(preview); if (generation === orderContext) documentPrintPending.value = false }
}

const paymentMethod = ref<'cash' | 'card'>('cash')
const paymentEvidence = ref('')
const handoverEvidence = ref('')
const paymentCommand = useOrderSalesCommand<OrderPaymentCommand>('payment', orderId)
const handoverCommand = useOrderSalesCommand<OrderHandoverCommand>('handover', orderId)
const commandBusy = computed(() => paymentCommand.busy.value || handoverCommand.busy.value || (isBarber.value && masterMonoBusy.value))
const fiscalRefresh = ref(0)
const profileApi = useApi()
let fiscalProfileSequence = 0, fiscalProfileActive = true, fiscalProfileScope = ''
const loadFiscalProfile = async () => {
  const sequence = ++fiscalProfileSequence, id = orderId.value, scope = JSON.stringify([id, auth.user])
  if (scope !== fiscalProfileScope) { shopFiscalProfile.value = null; externalFiscalReport.value = null; directRefundActive.value = false; fiscalProfileScope = scope }
  fiscalProfileError.value = ''; fiscalProfileLoading.value = false
  if (!import.meta.client || !auth.user?.id || !usesShopFiscal.value) return
  fiscalProfileLoading.value = true
  try {
    const value = await profileApi<{ order_id: number, fiscal_profile?: FiscalProfile }>(`/backoffice/shop-checkbox/orders/${id}/profile`, { retry: 0 })
      .catch((cause: { response?: { status?: number } }) => {
        if (cause.response?.status !== 500 || order.value?.channel !== 'shop') throw cause
        return profileApi<{ order_id: number, fiscal_profile?: FiscalProfile }>(`/backoffice/orders/${id}/shop-operations`, { retry: 0 })
      })
    if (!fiscalProfileActive || sequence !== fiscalProfileSequence || orderId.value !== id) return
    if (value.order_id !== Number(id) || !value.fiscal_profile || !fiscalProfiles.includes(value.fiscal_profile)) throw new Error('Invalid fiscal profile')
    shopFiscalProfile.value = value.fiscal_profile
  } catch { if (fiscalProfileActive && sequence === fiscalProfileSequence) fiscalProfileError.value = 'Не вдалося перевірити серверний фіскальний профіль. Нові фіскальні дії заблоковано; оновіть профіль.' }
  finally { if (fiscalProfileActive && sequence === fiscalProfileSequence) fiscalProfileLoading.value = false }
}
watch([orderId, () => JSON.stringify(auth.user), () => order.value?.revision, fiscalRefresh], loadFiscalProfile, { immediate: true, flush: 'sync' })
onBeforeUnmount(() => { fiscalProfileActive = false; fiscalProfileSequence++ })
watch([orderId, () => auth.user?.id], () => {
  paymentEvidence.value = ''; handoverEvidence.value = ''
}, { flush: 'sync' })
let salesRead = 0
const reloadSales = async () => {
  const generation = orderContext, id = orderId.value, request = ++salesRead
  try {
    const [nextOrder, nextFulfillment] = await Promise.all([api.getOrder(id), api.getOrderFulfillment(id)])
    if (generation !== orderContext || request !== salesRead || id !== orderId.value || String(nextOrder.id) !== id) return
    if ((nextOrder.revision ?? 0) < (order.value?.revision ?? 0)) return
    order.value = nextOrder; fulfillment.value = nextFulfillment; fiscalRefresh.value++
  }
  catch (err: unknown) {
    if (generation === orderContext && request === salesRead) toast.error(apiErrorMessage(err, 'Не вдалося оновити замовлення. Повторіть читання.'))
  }
}
const applyArchivedFacts = (result: OrderCancellationState) => {
  if (!order.value || !result.archived || result.order_status !== 'cancelled' ||
    result.order_id !== order.value.id || String(result.order_id) !== orderId.value) return
  if (result.revision >= (order.value.revision ?? 0)) {
    order.value = {
      ...order.value,
      archived: true,
      status: result.order_status,
      revision: result.revision,
      payment_status: result.payment_status,
      fiscal_status: result.fiscal_status,
      fulfillment_status: result.fulfillment_status,
    }
  }
}

const onOrderCancelled = async (result: OrderCancellationState) => {
  const wasArchived = archived.value
  applyArchivedFacts(result)
  if (!wasArchived && archived.value) toast.success('Замовлення скасовано й переміщено до архіву.')
  await Promise.all([reloadSales(), refreshNuxtData('backoffice-orders-list')])
}

const confirmCancellationFromStatus = async () => {
  StatusDialog.dismiss()
  await nextTick()
  cancellation.value?.showConfirmation()
}

const recordPayment = async () => {
  if (isBarber.value || qrOwnsSale.value || !order.value?.simulation || (!order.value.sales_actions?.can_record_payment && !paymentCommand.intent.value) || commandBusy.value) return
  const amount = orderAmountMinor(order.value.total_amount)
  if (!amount || (!paymentEvidence.value.trim() && !paymentCommand.intent.value)) return
  const id = order.value.id, generation = orderContext
  await paymentCommand.execute({ expected_revision: order.value.revision!, amount_minor: amount, method: paymentMethod.value, source: 'operator_confirmation', evidence: paymentEvidence.value.trim() },
    (body, key) => api.recordOrderPayment(id, body, key), async () => {
      if (generation !== orderContext) return
      paymentCommand.clear()
      paymentEvidence.value = ''
      if (isPosSale.value) awaitingCompletion.value = true
      await reloadSales()
    })
  if (generation === orderContext && !paymentCommand.intent.value && paymentCommand.error.value) await reloadSales()
}
const canUseHandover = computed(() => !!order.value && String(order.value.id) === orderId.value && (isBarber.value
  ? isPosSale.value && !order.value.simulation && (masterMonoHandoverAllowed.value || !!handoverCommand.intent.value) && !!auth.user?.is_active && auth.isAuthenticated && auth.user.can_record_sales === true && auth.user.can_accept_qr_payments === true
  : !!order.value.simulation))
const handover = async () => {
  if (!canUseHandover.value || !order.value || (!order.value.sales_actions?.can_handover && !handoverCommand.intent.value) || commandBusy.value) return
  if (!handoverEvidence.value.trim() && !handoverCommand.intent.value) return
  const id = order.value.id, generation = orderContext
  await handoverCommand.execute({ expected_revision: order.value.revision!, evidence: handoverEvidence.value.trim() },
    (body, key) => api.handoverOrder(id, body, key), async () => { if (generation !== orderContext) return; handoverCommand.clear(); handoverEvidence.value = ''; await reloadSales() })
  if (generation === orderContext && !handoverCommand.intent.value && handoverCommand.error.value) await reloadSales()
}

// Only a transition seen in this order context may start a new command.
// Opening an already paid order must remain read-only.
const posCompletionReady = computed(() => isPosSale.value && canUseHandover.value &&
  order.value?.sales_actions?.can_handover && !order.value.archived &&
  ['pending', 'confirmed', 'paid'].includes(order.value.status) &&
  (order.value.simulation ? order.value.payment_status === 'simulated_paid'
    : order.value.payment_status === 'paid' && masterMonoHandoverAllowed.value))
const finishSale = async () => {
  if (commandBusy.value || (!posCompletionReady.value && !handoverCommand.intent.value)) return
  handoverEvidence.value = 'Автоматичне завершення POS після підтвердження оплати'
  await handover()
}
const awaitingCompletion = ref(false)
watch([orderId, () => auth.user?.id, () => auth.sessionRevision], () => { awaitingCompletion.value = false }, { flush: 'sync' })
watch(order, (next, previous) => {
  if (!next || !previous || next.id !== previous.id || next.channel !== 'backoffice_pos') return
  if (!previous.sales_actions?.can_handover && next.sales_actions?.can_handover &&
      (next.revision ?? 0) > (previous.revision ?? 0)) awaitingCompletion.value = true
}, { flush: 'sync' })
watch([posCompletionReady, commandBusy, awaitingCompletion], ([ready, busy, active]) => {
  if (!active || !ready || busy || handoverCommand.intent.value || paymentCommand.intent.value) return
  awaitingCompletion.value = false
  void finishSale()
})

const canUpdateStatus = computed(() => !isBarber.value && !!order.value && String(order.value.id) === orderId.value && !statusLocked.value)
const canSubmitStatus = computed(() => canUpdateStatus.value && !statusPending.value && statusDraft.value !== order.value?.status &&
  statusOptions.value.some(option => option.value === statusDraft.value))

const openStatus = () => {
  if (!canUpdateStatus.value || !order.value) return
  statusDraft.value = order.value.status
  statusError.value = ''
  void StatusDialog.show(orderId.value)
}

const updateStatus = async () => {
  if (!canSubmitStatus.value || !order.value) return
  if (statusDraft.value === 'cancelled') {
    await confirmCancellationFromStatus()
    return
  }

  const generation = orderContext, id = order.value.id, status = statusDraft.value
  statusPending.value = true
  statusError.value = ''

  try {
    const result = await api.updateOrderStatus(id, status)
    if (generation !== orderContext || result.id !== id) return
    order.value = result
    toast.success('Статус замовлення оновлено.')
    await reloadSales()
    if (generation === orderContext) StatusDialog.dismiss()
  }
  catch (err: unknown) {
    if (generation !== orderContext) return
    statusError.value = apiErrorMessage(err, 'Не вдалося оновити статус замовлення.')
  }
  finally {
    if (generation === orderContext) statusPending.value = false
  }
}
</script>

<template>
  <div class="order-detail mx-auto max-w-7xl space-y-4">
    <header>
      <NuxtLink :to="{ path: '/orders', query: { channel: isPosSale ? 'backoffice_pos' : undefined, archive: archived ? 'archived' : undefined } }" class="inline-flex min-h-11 items-center gap-2 text-sm text-ui-secondary">
        <ArrowLeftIcon class="h-4 w-4" aria-hidden="true" />{{ archived ? 'До архіву' : 'До замовлень' }}
      </NuxtLink>
      <BaseCard padding="sm" class="order-heading liquid-glass">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h1 ref="orderHeading" tabindex="-1" class="text-2xl font-semibold">Замовлення #{{ orderId }}</h1>
              <BaseBadge v-if="order && String(order.id) === orderId && (!isBarber || isPosSale)" :tone="statusTones[order.status as keyof typeof statusTones] || 'neutral'" dot>
                {{ statusLabels[order.status] || order.status }}
              </BaseBadge>
            </div>
            <p v-if="order?.created_at && String(order.id) === orderId" class="mt-1 text-xs text-ui-secondary">{{ formatDateTime(order.created_at) }}</p>
          </div>
          <div v-if="order && String(order.id) === orderId && (!isBarber || isPosSale)" class="flex w-full flex-wrap items-center gap-3 sm:w-auto sm:justify-end">
            <div class="mr-auto sm:text-right">
              <p class="text-xs text-ui-secondary">Сума замовлення</p>
              <p class="text-xl font-semibold tabular-nums">{{ formatMoney(order.total_amount) }}</p>
            </div>
            <BaseButton v-if="canUpdateStatus" variant="primary" size="lg" aria-haspopup="dialog" :disabled="statusPending" @click="openStatus">
              <ArrowPathIcon class="h-4 w-4" aria-hidden="true" />
              Змінити статус
            </BaseButton>
            <OrderCancellation
              v-if="!isBarber && auth.user?.is_active"
              ref="cancellation"
              :key="`${order.id}:${auth.user.id}:${auth.sessionRevision}`"
              :order-id="order.id"
              :revision="order.revision"
              :archived="archived"
              :can-open-payment-review="order.channel === 'shop'"
              @cancelled="onOrderCancelled"
              @archived-facts="applyArchivedFacts"
              @reconcile="openPaymentDetails"
              @focus-fallback="orderHeading?.focus()"
            />
            <BaseButton v-if="isPosSale" to="/orders/pos" variant="neutral" size="lg">
              <PlusIcon class="h-5 w-5" aria-hidden="true" />Продати ще товар
            </BaseButton>
          </div>
        </div>
      </BaseCard>
    </header>
    <p v-if="error" role="alert" class="rounded-xl bg-ui-danger-surface p-3 text-sm text-ui-danger">{{ apiErrorMessage(error, 'Не вдалося завантажити замовлення.') }}</p>
    <div v-if="pending && (!order || String(order.id) !== orderId)" class="space-y-3"><div v-for="index in 3" :key="index" class="h-24 animate-pulse rounded-2xl bg-ui-subtle" /></div>
    <div v-else-if="order && String(order.id) === orderId" :key="orderId" class="space-y-4">
      <BaseCard v-if="!isBarber" as="section" padding="sm" aria-label="Стан замовлення">
        <OrderProjections :order="order" compact />
      </BaseCard>
      <BaseBadge v-if="order.simulation && (!isBarber || isPosSale)" tone="warning">Тестовий продаж · без реальних платежів</BaseBadge>
      <StatusContent v-if="!isBarber" compact max-width-class="max-w-md" dialog-label="Змінити статус замовлення" :busy="statusPending">
        <template #head>
          <ModalHeading hide-close>Змінити статус замовлення</ModalHeading>
        </template>
        <template #body>
          <form class="space-y-4" @submit.prevent="updateStatus">
            <BaseSelect v-model="statusDraft" inline-menu label="Новий статус" aria-label="Новий статус"
              :options="statusOptions" :disabled="statusPending || statusLocked" />
            <p v-if="statusLocked" class="text-sm text-ui-secondary">Замовлення закрите.</p>
            <p v-if="statusError" class="ui-status-danger rounded-xl p-3 text-sm" role="alert">{{ statusError }}</p>
            <footer class="backoffice-modal-actions">
              <BaseButton variant="neutral" :disabled="statusPending" @click="StatusDialog.dismiss()">Закрити</BaseButton>
              <BaseButton type="submit" variant="primary" :loading="statusPending" :disabled="!canSubmitStatus">
                {{ statusDraft === 'cancelled' ? 'Продовжити' : 'Оновити статус' }}
              </BaseButton>
            </footer>
          </form>
        </template>
      </StatusContent>
      <p v-if="fulfillmentError" class="rounded-xl bg-ui-warning-surface p-3 text-sm text-ui-warning" role="status">Не вдалося оновити окремий статус виконання: {{ apiErrorMessage(fulfillmentError, 'показано дані замовлення.') }}</p>
      <div v-if="!isBarber || isPosSale" class="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <BaseCard as="section" class="min-w-0">
          <h2 class="flex items-center gap-2 text-lg font-semibold"><ShoppingBagIcon class="h-5 w-5 text-ui-secondary" aria-hidden="true" />Позиції <span class="text-sm text-ui-secondary" aria-hidden="true">{{ orderItems.length }}</span></h2>
          <p v-if="hasOutstandingProcurement" role="status" class="mt-3 rounded-xl bg-ui-warning-surface p-3 text-sm text-ui-warning">Частина товарів очікує надходження.</p>
          <div class="mt-1 divide-y divide-ui sm:mt-2">
            <article v-for="{ item, photo } in visibleOrderItems" :key="item.id" class="grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-x-2.5 gap-y-0.5 py-1.5 sm:gap-x-3 sm:py-2">
              <span class="col-start-1 row-span-2 row-start-1 grid h-11 w-11 place-items-center overflow-hidden self-center rounded-lg border border-ui bg-ui-subtle text-ui-secondary sm:h-12 sm:w-12" aria-hidden="true">
                <img v-if="photo" :src="photo" alt="" width="48" height="48" loading="lazy" class="h-full w-full object-contain" @error="markPhotoFailed(item.id, photo)">
                <PhotoIcon v-else class="h-5 w-5" />
              </span>
              <h3 class="col-span-2 col-start-2 row-start-1 min-w-0 self-end text-sm font-medium leading-snug [overflow-wrap:anywhere] sm:col-span-1">
                <BaseButton variant="ghost" size="sm" aria-haspopup="dialog" @click="previewItemId = item.id"
                  class="max-w-full text-left">
                  {{ item.product_name || `Товар #${item.product_id}` }}
                </BaseButton>
              </h3>
              <p class="col-start-2 row-start-2 text-xs text-ui-secondary">{{ item.quantity }} шт. × {{ snapshotMoney(item.price) }}</p>
              <p class="col-start-3 row-start-2 whitespace-nowrap text-right text-sm font-semibold tabular-nums sm:row-span-2 sm:row-start-1 sm:self-center">{{ snapshotMoney(item.total_price) }}</p>
            </article>
          </div>
          <p v-if="!orderItems.length" class="py-3 text-sm text-ui-secondary">Товари відсутні.</p>
          <div v-if="Number(order.discount_amount) > 0 || order.promo_code" class="mt-2 flex flex-wrap justify-between gap-2 border-t border-ui pt-3 text-sm text-ui-secondary"><span>До знижки: {{ snapshotMoney(order.subtotal_amount) }}</span><span>Знижка: {{ snapshotMoney(order.discount_amount) }}</span><span v-if="order.promo_code">Промокод: {{ order.promo_code }}</span></div>
          <details v-if="!isBarber" class="mt-3 border-t border-ui pt-2"><summary class="cursor-pointer py-2 text-sm font-medium"><ClipboardDocumentListIcon class="mr-1 inline h-4 w-4" aria-hidden="true" />Склад, ціни та знижки</summary>
          <BaseTable
            caption="Позиції замовлення"
            wrapper-class="mt-4 rounded-2xl"
            min-width="1240px"
          >
            <template #head>
                <tr>
                  <th>Товар</th>
                  <th>SKU</th>
                  <th>Замовлено</th>
                  <th>Зі складу</th>
                  <th>Під закупівлю</th>
                  <th>Отримано</th>
                  <th>Статус закупівлі</th>
                  <th>Базова ціна</th>
                  <th>Фінальна ціна</th>
                  <th>Знижка snapshot</th>
                  <th>Promotion snapshot</th>
                  <th>Сума snapshot</th>
                </tr>
            </template>
                <tr v-for="{ item, photo } in visibleOrderItems" :key="item.id">
                  <td>
                    <div class="flex items-center gap-2">
                      <img v-if="photo" :src="photo" alt="" width="32" height="32" loading="lazy" class="h-8 w-8 shrink-0 rounded-md bg-ui-subtle object-contain" @error="markPhotoFailed(item.id, photo)">
                      <span v-else class="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-ui-subtle text-ui-secondary" aria-hidden="true"><PhotoIcon class="h-4 w-4" /></span>
                      <div>
                        <p class="font-medium text-ui-primary">
                          <BaseButton variant="ghost" size="sm" aria-haspopup="dialog" @click="previewItemId = item.id"
                            class="max-w-full text-left">
                            {{ item.product_name || `Товар #${item.product_id}` }}
                          </BaseButton>
                        </p>
                        <p class="mt-1 text-xs text-ui-muted">Product ID: {{ item.product_id }}</p>
                      </div>
                    </div>
                  </td>
                  <td class="text-ui-secondary">{{ item.product_sku || '—' }}</td>
                  <td class="text-ui-secondary">{{ item.quantity }}</td>
                  <td class="text-ui-secondary">{{ item.quantity_from_stock }}</td>
                  <td class="text-ui-secondary">{{ item.quantity_to_order }}</td>
                  <td class="text-ui-secondary">{{ item.quantity_received_for_order }}</td>
                  <td class="text-ui-secondary">{{ procurementStatusLabel(item.procurement_status) }}</td>
                  <td class="text-ui-secondary">{{ snapshotMoney(item.base_price) }}</td>
                  <td class="text-ui-secondary">{{ snapshotMoney(item.price) }}</td>
                  <td class="text-ui-secondary">{{ snapshotMoney(item.discount_amount) }}</td>
                  <td class="text-ui-secondary">
                    <p>ID: {{ snapshotValue(item.shop_promotion_id) }}</p>
                    <p class="mt-1">Назва: {{ snapshotValue(item.promotion_name) }}</p>
                    <p class="mt-1">Код: {{ snapshotValue(item.promotion_code) }}</p>
                  </td>
                  <td class="font-medium text-ui-primary">{{ snapshotMoney(item.total_price) }}</td>
                </tr>
          </BaseTable>
          </details>
        </BaseCard>
        <aside v-if="!isBarber" class="min-w-0 space-y-3">
          <BaseCard as="section" padding="sm">
            <h2 class="flex items-center gap-2 font-semibold"><UserIcon class="h-5 w-5 text-ui-secondary" aria-hidden="true" />Клієнт</h2>
            <p class="mt-2 break-words font-medium">{{ fullCustomerName === '—' ? 'Без контакту' : fullCustomerName }}</p>
            <a v-if="order.customer_phone" :href="`tel:${order.customer_phone}`" class="mt-1 inline-block text-sm text-ui-secondary underline underline-offset-2">{{ order.customer_phone }}</a>
            <dl class="mt-2 text-sm" data-testid="order-callback-preference">
              <dt class="sr-only">Уточнення телефоном</dt>
              <dd class="text-ui-secondary">{{ order.callback_requested === true ? 'Просить передзвонити для уточнення деталей' : order.callback_requested === false ? 'Дзвінок не запитано' : 'Не вказано (історичний вибір невідомий)' }}</dd>
            </dl>
            <p v-if="order.comment" class="mt-3 whitespace-pre-line break-words rounded-xl bg-ui-subtle p-3 text-sm">{{ order.comment }}</p>
            <details v-if="order.customer_email" class="mt-2">
              <summary class="cursor-pointer py-1 text-sm text-ui-secondary">Email клієнта</summary>
              <p class="mt-1 break-all text-sm">{{ order.customer_email }}</p>
            </details>
          </BaseCard>
          <BaseCard v-if="!isPosSale" as="section" padding="sm">
            <h2 class="flex items-center gap-2 font-semibold"><TruckIcon class="h-5 w-5 text-ui-secondary" aria-hidden="true" />Доставка</h2>
            <p v-if="order.fulfillment_method === 'pickup'" class="mt-2 text-sm">Отримання у салоні</p>
            <dl v-if="visibleShippingRows.length" class="mt-2 space-y-1 text-sm">
              <div v-for="row in visibleShippingRows" :key="row.label" class="grid grid-cols-[6rem_minmax(0,1fr)] gap-2">
                <dt class="text-ui-secondary">{{ row.label }}</dt><dd class="break-words">{{ row.value }}</dd>
              </div>
            </dl>
            <p v-else-if="order.fulfillment_method !== 'pickup'" class="mt-2 text-sm text-ui-secondary">Дані доставки не вказані.</p>
          </BaseCard>
        </aside>
      </div>
      <template v-if="order.channel === 'shop' && !isBarber">
        <details id="shop-payment-resolution" ref="paymentDetails" class="order-disclosure base-card">
          <summary><CreditCardIcon class="order-summary-icon" aria-hidden="true" /><span>Оплата та звірка</span><ChevronDownIcon class="order-chevron" aria-hidden="true" /></summary>
          <div class="mt-3 space-y-3">
            <p class="text-sm text-ui-secondary" aria-label="Спосіб оплати">{{ orderPaymentMethodLabel(order) }}</p>
            <OrderShopMonoCancellation :order="order" @changed="reloadSales" />
            <OrderShopPayments :order="order" :refresh-token="fiscalRefresh" @changed="reloadSales" />
            <OrderShopPaymentResolution :order="order" :refresh-token="fiscalRefresh" @changed="reloadSales" />
          </div>
        </details>
        <details class="order-disclosure base-card">
          <summary><ClipboardDocumentListIcon class="order-summary-icon" aria-hidden="true" /><span>Виконання</span><ChevronDownIcon class="order-chevron" aria-hidden="true" /></summary>
          <div class="mt-3">
            <OrderShopOperations :order="order" :refresh-token="fiscalRefresh" @changed="reloadSales" @fiscal-report="externalFiscalReport = $event" />
          </div>
        </details>
      </template>
      <div v-if="order.channel !== 'shop' && (isPosSale || !orderUsesNovaPoshta(order))" class="space-y-4">
      <section v-if="isBarber && order.channel === 'backoffice_pos' && order.simulation" aria-label="Історичний тестовий продаж">
        <BaseNotice tone="warning" role="status">Це історичний тестовий запис. Оплата недоступна. Для продажу створіть нове замовлення.</BaseNotice>
      </section>
      <OrderMasterMono v-if="isBarber && order.channel === 'backoffice_pos' && !order.simulation" :order="order" :refresh-token="fiscalRefresh" :blocked="paymentCommand.busy.value || handoverCommand.busy.value || !!paymentCommand.intent.value || !!handoverCommand.intent.value || legacyQrOwnsSale" @selected="masterMonoSelected = $event" @ready="masterMonoReady = $event" @busy="masterMonoBusy = $event" @handover-allowed="masterMonoHandoverAllowed = $event" @changed="reloadSales" />
      <OrderQrMock v-if="order.channel === 'backoffice_pos' && order.simulation && !isBarber" :order="order" :refresh-token="fiscalRefresh" @owner="legacyQrOwnsSale = $event" @changed="reloadSales" />
      <div v-if="isPosSale" aria-live="polite">
        <BaseNotice v-if="order.status === 'completed'" tone="success" role="status">Продаж завершено.</BaseNotice>
        <BaseLoader v-else-if="handoverCommand.busy.value" inline label="Завершуємо продаж…" />
        <BaseNotice v-if="handoverCommand.error.value" role="alert" tone="warning">Перевірте стан продажу. Повторно оплачувати не потрібно.</BaseNotice>
        <BaseButton variant="neutral" v-if="canUseHandover && (handoverCommand.intent.value || (posCompletionReady && handoverCommand.error.value))"
          :disabled="commandBusy" @click="finishSale">Повторити завершення продажу</BaseButton>
      </div>
      <BaseCard as="section" v-if="!orderUsesNovaPoshta(order) && (!isPosSale || (!isBarber && (order.simulation || order.payments?.length)))" class="space-y-4">
        <h2 class="flex items-center gap-2 text-lg font-semibold"><CreditCardIcon class="h-5 w-5" aria-hidden="true" />{{ isPosSale ? 'Оплата' : 'Оплата та видача' }}</h2>
        <BaseNotice v-if="order.simulation" tone="warning" role="status">Ізольована тестова симуляція. Записи не підтверджують реальний розрахунок.</BaseNotice>
        <p v-else-if="!isPosSale">Лише підготовка замовлення. Реальні оплата та видача заблоковані до дозволеного фіскального сценарію.</p>
        <details v-if="!isPosSale && !isBarber && order.sales_actions?.blocking_reasons?.length" class="text-sm text-ui-secondary"><summary class="cursor-pointer">Чому дія недоступна: технічні причини</summary><p v-for="reason in order.sales_actions.blocking_reasons" :key="reason" class="mt-2 break-words">{{ reason }}</p></details>
        <details v-if="!isBarber && !qrOwnsSale && order.simulation && (order.sales_actions?.can_record_payment || paymentCommand.intent.value)" :open="!isPosSale || !!paymentCommand.intent.value"><summary class="cursor-pointer font-medium">Інший тестовий спосіб оплати</summary><div class="mt-3 grid gap-3 sm:grid-cols-2">
          <BaseSelect v-model="paymentMethod" label="Спосіб тестової оплати" :disabled="commandBusy || !!paymentCommand.intent.value"
            :options="[{ value: 'cash', label: 'Готівка' }, { value: 'card', label: 'Картка (без списання)' }]" />
          <BaseInput v-model="paymentEvidence" label="Підстава тестової оплати" :disabled="commandBusy || !!paymentCommand.intent.value" />
          <BaseButton variant="primary" :loading="paymentCommand.busy.value" :disabled="commandBusy || (!paymentEvidence.trim() && !paymentCommand.intent.value)" @click="recordPayment">{{ paymentCommand.intent.value ? 'Повторити тестову оплату' : 'Записати тестову оплату' }}</BaseButton>
        </div></details>
        <BaseNotice v-if="paymentCommand.error.value" role="alert" tone="warning">{{ paymentCommand.error.value }}</BaseNotice>
        <div v-if="!isPosSale && canUseHandover && (order.sales_actions?.can_handover || handoverCommand.intent.value)" class="space-y-3">
          <BaseInput v-model="handoverEvidence" :label="order.simulation ? 'Підстава тестової видачі' : 'Підстава видачі'" :disabled="commandBusy || !!handoverCommand.intent.value" />
          <BaseButton variant="primary" size="lg" :loading="handoverCommand.busy.value" :disabled="commandBusy || (!handoverEvidence.trim() && !handoverCommand.intent.value)" @click="handover">{{ order.simulation ? (handoverCommand.intent.value ? 'Повторити тестову видачу' : 'Підтвердити тестову видачу') : (handoverCommand.intent.value ? 'Повторити підтвердження видачі' : 'Підтвердити видачу') }}</BaseButton>
        </div>
        <BaseNotice v-if="!isPosSale && handoverCommand.error.value" role="alert" tone="warning">{{ isBarber ? 'Видачу ще не підтверджено. Перевірте стан або зверніться до адміністратора.' : handoverCommand.error.value }}</BaseNotice>
        <details v-if="!isBarber && (order.payments?.length || (!isPosSale && order.handovers?.length))"><summary class="cursor-pointer py-2 text-sm font-medium">{{ isPosSale ? 'Історія оплати' : 'Історія оплати та видачі' }}</summary><div class="mt-2 space-y-2 text-sm">        <ul v-if="!isBarber" class="space-y-2"><li v-for="payment in order.payments || []" :key="payment.id">{{ payment.simulation ? 'Тестова оплата' : 'Оплата' }} · {{ formatMoney((payment.amount_minor / 100).toFixed(2)) }} · {{ payment.method }} · {{ payment.source }} · {{ payment.evidence }} · {{ formatDateTime(payment.created_at) }}</li></ul>
        <ul v-if="!isPosSale && !isBarber" class="space-y-2"><li v-for="fact in order.handovers || []" :key="fact.id">{{ fact.simulation ? 'Тестова видача' : 'Видача' }} · {{ fact.evidence }} · {{ formatDateTime(fact.created_at) }}</li></ul>
</div></details>
      </BaseCard>

      </div>
      <OrderMasterMonoRefund v-if="isPosSale && !order.simulation && canManagePosRefund"
        :key="order.id" :order-id="order.id" :revision="order.revision"
        @changed="reloadSales" />

      <template v-if="!isBarber">
        <BaseCard v-if="usesShopFiscal && !fiscalProfileReady" as="section" padding="sm" aria-label="Перевірка фіскального профілю" class="flex flex-wrap items-center justify-between gap-2">
          <p class="text-sm text-ui-secondary" role="status">{{ fiscalProfileError ? 'Фіскальні дії недоступні. Оновіть профіль.' : 'Перевіряємо фіскальний профіль…' }}</p>
          <BaseButton variant="neutral" size="sm" :loading="fiscalProfileLoading" @click="loadFiscalProfile">Оновити фіскальний профіль</BaseButton>
        </BaseCard>
        <BaseCard v-if="!isPosSale" padding="none">
          <details class="order-disclosure" :open="orderUsesNovaPoshta(order)"><summary><TruckIcon class="order-summary-icon" aria-hidden="true" /><span>Відправлення та ТТН</span><ChevronDownIcon class="order-chevron" aria-hidden="true" /></summary><div class="mt-3 space-y-4"><OrderShopNPDirectReturn v-if="order.channel === 'shop' && (order.payment_channel === 'online_monobank' || order.payment_method === 'onlineCard') && order.fulfillment_method === 'nova_poshta'" :key="order.id" :order="order" :refresh-token="fiscalRefresh" @changed="reloadSales" /><OrderShopNPReturns v-if="(usesCheckbox || usesUnpaidReturnFlow) && order.fulfillment_method === 'nova_poshta'" :profile-ready="usesUnpaidReturnFlow || fiscalProfileReady" :inert="!usesUnpaidReturnFlow && !fiscalProfileReady || undefined" :order="order" :refresh-token="fiscalRefresh" @changed="reloadSales" /><OrderShopCarrierReturns :inert="!fiscalProfileReady || undefined" v-if="usesShopFiscal && shopFiscalProfile !== null && !usesCheckbox && !usesExternalReceipt && order.fulfillment_method === 'nova_poshta'" :order="order" :refresh-token="fiscalRefresh" @changed="reloadSales" /><OrderShipments v-if="legacyShipmentOrder" :order="legacyShipmentOrder" @changed="reloadSales" /></div></details>
        </BaseCard>
        <details class="order-disclosure base-card"><summary><DocumentTextIcon class="order-summary-icon" aria-hidden="true" /><span>Документи та чеки</span><ChevronDownIcon class="order-chevron" aria-hidden="true" /></summary><div class="mt-3 space-y-4">
      <BaseCard as="section" padding="sm">
        <h2 class="font-semibold">Попередні документи SC</h2>
        <p class="mb-3 mt-1 text-sm text-ui-secondary">Нефіскальні документи</p>
        <div class="flex flex-wrap gap-3">
          <BaseButton variant="primary" :disabled="documentPending || !order.revision" @click="createDocument">{{ preliminaryCommand.intent.value ? 'Повторити запит документа' : 'Створити нову версію документа' }}</BaseButton>
          <BaseButton v-for="document in order.preliminary_documents || []" :key="document.id" variant="neutral" :disabled="documentPending" @click="openDocument(document)">{{ document.number }} · v{{ document.version }} · Перегляд / друк</BaseButton>
        </div>
        <p v-if="!order.preliminary_documents?.length" class="mt-3 text-sm text-ui-secondary">Документи відсутні.</p>
        <p v-if="documentError" class="mt-3 text-sm text-ui-danger" role="alert">{{ documentError }}</p>
      </BaseCard>

          <OrderShopExternalReceipt v-if="usesExternalReceipt && fiscalProfileReady" :key="order.id" :order-id="order.id" :revision="order.revision" :refund-active="directRefundActive" @changed="reloadSales" />
          <OrderShopCheckboxFiscal v-else-if="usesCheckbox" :profile-ready="fiscalProfileReady" :inert="!fiscalProfileReady || undefined" :aria-busy="!fiscalProfileReady" :order="order" :refresh-token="fiscalRefresh" @changed="reloadSales" />
          <OrderShopFiscal :inert="!fiscalProfileReady || undefined" v-else-if="usesShopFiscal && shopFiscalProfile !== null && !usesExternalReceipt" :order="order" :refresh-token="fiscalRefresh" @changed="reloadSales" />
          <OrderFiscalMock v-else-if="!usesShopFiscal" :order="order" :refresh-token="fiscalRefresh" :sale-automation-owned="ettnOwner === 'checkbox_ettn' || qrOwnsSale" @changed="reloadSales" />
        </div></details>
        <details id="shop-direct-refund" class="order-disclosure base-card"><summary><ArrowUturnLeftIcon class="order-summary-icon" aria-hidden="true" /><span>Повернення</span><ChevronDownIcon class="order-chevron" aria-hidden="true" /></summary><div class="mt-3"><OrderShopDirectRefund v-if="usesExternalReceipt" :inert="!fiscalProfileReady || undefined" :key="order.id" :order-id="order.id" :revision="order.revision" @changed="reloadSales" @active="directRefundActive = $event" /><OrderShopCheckboxReturns v-else-if="usesCheckbox" :profile-ready="fiscalProfileReady" :inert="!fiscalProfileReady || undefined" :aria-busy="!fiscalProfileReady" :order="order" :refresh-token="fiscalRefresh" @changed="reloadSales" /><OrderShopReturns :inert="!fiscalProfileReady || undefined" v-else-if="usesShopFiscal && shopFiscalProfile !== null && !usesExternalReceipt" :order="order" :refresh-token="fiscalRefresh" @changed="reloadSales" /><OrderReturnsMock v-else-if="!usesShopFiscal" :order="order" :refresh-token="fiscalRefresh" @changed="reloadSales" /></div></details>
        <details class="order-disclosure base-card"><summary><Cog6ToothIcon class="order-summary-icon" aria-hidden="true" /><span>Автоматизація ЕТТН</span><ChevronDownIcon class="order-chevron" aria-hidden="true" /></summary><div class="mt-3"><OrderEttnMock :order="order" :refresh-token="fiscalRefresh" @owner="ettnOwner = $event" @changed="reloadSales" /></div></details>
        <details class="order-disclosure base-card">
          <summary><ChartBarIcon class="order-summary-icon" aria-hidden="true" /><span>{{ usesExternalReceipt ? 'Фіскальний звіт замовлення' : 'Звіти каси' }}</span><ChevronDownIcon class="order-chevron" aria-hidden="true" /></summary>
          <div class="mt-3">
            <section v-if="usesExternalReceipt" class="base-card rounded-2xl space-y-3 p-4" aria-label="Фіскальний звіт mono → Checkbox">
              <p v-if="!externalFiscalReport">Підтверджених зовнішніх чеків для звіту ще немає.</p>
              <template v-else>
                <p>mono → Checkbox · {{ externalFiscalReport.authority === 'test' ? 'Тестові дані' : 'Дані провайдера' }}</p>
                <dl class="space-y-2">
                  <div v-for="entry in externalFiscalReport.entries" :key="entry.receipt_id" class="flex flex-wrap items-start justify-between gap-2">
                    <dt class="min-w-0">
                      <span>{{ entry.kind === 'sale' ? 'Продаж' : 'Повернення' }}</span>
                      <span class="block break-all text-sm text-ui-secondary">{{ entry.receipt_id }}</span>
                      <span v-if="entry.original_receipt_id" class="block break-all text-sm text-ui-secondary">Чек продажу · {{ entry.original_receipt_id }}</span>
                    </dt>
                    <dd class="font-semibold">{{ formatMoney(entry.amount_minor / 100) }}</dd>
                  </div>
                  <div class="flex justify-between gap-2 border-t border-ui pt-2" data-testid="external-fiscal-net">
                    <dt>Залишок після повернень</dt><dd class="font-semibold">{{ formatMoney(externalFiscalReport.net_minor / 100) }}</dd>
                  </div>
                </dl>
              </template>
            </section>
            <OrderShopExternalFiscalReconciliation v-if="usesExternalReceipt && fiscalProfileReady" :key="order.id"
              :order-id="order.id" :revision="order.revision" :refresh-token="fiscalRefresh" />
            <ShopCheckboxReports v-else-if="usesCheckbox" :profile-ready="fiscalProfileReady" :inert="!fiscalProfileReady || undefined" :aria-busy="!fiscalProfileReady" :refresh-token="fiscalRefresh" @changed="reloadSales" />
            <ShopFiscalReports :inert="!fiscalProfileReady || undefined" v-else-if="usesShopFiscal && shopFiscalProfile !== null && !usesExternalReceipt" :refresh-token="fiscalRefresh" @changed="reloadSales" />
            <FiscalReportsMock v-else-if="!usesShopFiscal" :refresh-token="fiscalRefresh" @changed="reloadSales" />
          </div>
        </details>
        <details class="order-disclosure base-card"><summary><Cog6ToothIcon class="order-summary-icon" aria-hidden="true" /><span>Технічні дані та синхронізація</span><ChevronDownIcon class="order-chevron" aria-hidden="true" /></summary><div class="mt-3 space-y-4 text-sm">
          <dl class="grid gap-3 sm:grid-cols-2"><div v-for="row in [...syncRows, ...technicalShippingRows]" :key="row.label"><dt class="text-ui-secondary">{{ row.label }}</dt><dd class="mt-1 break-words">{{ displayValue(row.value) }}</dd></div></dl>
          <details v-if="shippingPayloadEntries.length"><summary class="cursor-pointer py-2">Shipping payload</summary><div class="mt-2 grid gap-3 md:grid-cols-2"><article v-for="[key, value] in shippingPayloadEntries" :key="key" class="min-w-0 rounded-xl bg-ui-subtle p-3"><p class="break-all text-xs text-ui-secondary">{{ key }}</p><pre class="mt-2 whitespace-pre-wrap break-all text-xs">{{ typeof value === 'string' ? value : JSON.stringify(value, null, 2) }}</pre></article></div></details>
        </div></details>
      </template>
      <PosProductDetails
        :order="previewItemId == null ? undefined : { id: order.id, items: orderItems, initialItemId: previewItemId }"
        @close="previewItemId = null"
      />
    </div>
  </div>
</template>

<style scoped>
.order-heading {
  backdrop-filter: blur(18px) saturate(125%);
}

.order-disclosure {
  border-radius: 1rem;
  padding-inline: 1rem;
  box-shadow: none;
}

.order-disclosure > summary {
  display: flex;
  align-items: center;
  gap: .625rem;
  min-height: 3rem;
  padding-block: .625rem;
  cursor: pointer;
  list-style: none;
  font-size: .875rem;
  font-weight: 600;
}

.order-disclosure > summary::-webkit-details-marker { display: none; }
.order-disclosure > summary:focus-visible { outline: 2px solid var(--bo-accent); outline-offset: 2px; border-radius: .5rem; }
.order-disclosure[open] { padding-bottom: 1rem; }
.order-disclosure[open] > summary { border-bottom: 1px solid var(--bo-border); }
.order-summary-icon, .order-chevron { width: 1.125rem; height: 1.125rem; flex: none; }
.order-chevron { margin-inline-start: auto; }
.order-disclosure[open] > summary .order-chevron { transform: rotate(180deg); }

@supports not (backdrop-filter: blur(1px)) {
  .order-heading { background: var(--bo-surface); }
}

@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  .order-heading { background: var(--bo-surface); backdrop-filter: none; }
}
</style>
