<script setup lang="ts">
const { paymentText } = usePaymentDisplay()
const { runtimeMessage } = useShopRuntimeDisplay()
const props = defineProps<{ orderId: number, guestToken?: string, resumeGuest?: boolean, orderPath?: string, autoStart?: boolean, primaryHeading?: boolean, allowCancellation?: boolean }>()
const emit = defineEmits<{ 'method-changed': [method: string], 'order-status-changed': [] }>()
const { payment, busy, error, errorKind, refresh, create, changeMethod, cancellationVersion, cancelPayment, recordRedirect, redirectFailed, getCapabilities, hasGuestCapability, presentationFailure, iframeFailed } = useOrderPayment(() => props.orderId, () => props.guestToken, props.resumeGuest)
const paymentRoot = ref<HTMLElement | null>(null)
const widgetOpen = ref(false)
const preparing = ref(false)
const widgetFits = ref(false)
const widgetFrameKey = ref(0)
let presentationRevision = 0
const updateWidgetOpen = (value: boolean) => { if (!value) closeWidget(true) }
let restoreWidgetFocus = false
const widgetClosed = () => {
  if (restoreWidgetFocus && !widgetOpen.value && active && paymentRoot.value?.isConnected && document.activeElement === document.body)
    paymentRoot.value.querySelector<HTMLElement>('.order-payment__actions button, .order-payment__actions a')?.focus()
  restoreWidgetFocus = false
}
const closeWidget = (restoreFocus = false) => {
  restoreWidgetFocus = restoreFocus
  widgetOpen.value = false; presentationRevision++; widgetFrameKey.value++
}
// Includes the drawer header, footer and a full 576px provider viewport.
const measureWidgetSpace = () => {
  const viewport = window.visualViewport
  widgetFits.value = Math.min(window.innerWidth, viewport?.width ?? window.innerWidth) >= 608
    && Math.min(window.innerHeight, viewport?.height ?? window.innerHeight) >= 800
  if (!widgetFits.value && widgetOpen.value) closeWidget()
}
let active = false
let navigationRevision = 0
const auth = useCustomerAuthStore()
const identity = () => JSON.stringify([props.orderId, props.guestToken, auth.customer?.id, auth.sessionRevision, auth.isAuthenticated])
let autoStartContext: { revision: number, identity: string } | undefined
watch(identity, () => { autoStartContext = undefined; closeWidget(); preparing.value = false }, { flush: 'sync' })
let removeNavigationGuard: (() => void) | undefined
onMounted(() => {
  active = true
  measureWidgetSpace()
  window.addEventListener('resize', measureWidgetSpace)
  window.visualViewport?.addEventListener('resize', measureWidgetSpace)
  removeNavigationGuard = useRouter().beforeEach(() => { navigationRevision++; closeWidget() })
  if (props.autoStart) autoStartContext = { revision: navigationRevision, identity: identity() }
})
onBeforeUnmount(() => { active = false; navigationRevision++; closeWidget(); removeNavigationGuard?.(); window.removeEventListener('resize', measureWidgetSpace); window.visualViewport?.removeEventListener('resize', measureWidgetSpace) })
const paid = computed(() => Boolean(payment.value?.paid || ['accepted', 'paid_receipt_pending'].includes(payment.value?.status || '')))
const cancelled = computed(() => payment.value?.order_id === props.orderId && payment.value.order?.status === 'cancelled' && !paid.value)
const apiFailure = computed(() => !paid.value && Boolean(payment.value?.payment_failure || payment.value?.payment_status === 'failed'))
const widgetUrl = computed(() => !error.value && payment.value?.order_id === props.orderId && payment.value.enabled
  && !cancelled.value && !apiFailure.value && presentationFailure?.value !== 'iframe' && !payment.value.paid && payment.value.status === 'waiting' && payment.value.actions?.continue_payment !== false
  && payment.value.presentation_mode === 'iframe' && Number.isSafeInteger(payment.value.attempt_id) && (payment.value.attempt_id || 0) > 0
  ? safePaymentEmbedUrl(payment.value.embed_url) : null)
const navigatePayment = (url: string | null) => {
  if (!url) return
  recordRedirect()
  try { window.location.assign(url) }
  catch { redirectFailed() }
}
const showPayment = () => {
  if (document.hidden || error.value) return
  measureWidgetSpace()
  if (widgetUrl.value && widgetFits.value) { restoreWidgetFocus = false; widgetFrameKey.value++; widgetOpen.value = true }
  else navigatePayment(pageUrl.value)
}
const beginPayment = async () => {
  if (preparing.value || busy.value || !payment.value?.enabled || payment.value.status !== 'not_started'
    || payment.value.paid || error.value || payment.value.actions?.start === false) return
  const context = identity(), revision = navigationRevision
  preparing.value = true
  const presentation = presentationRevision
  try {
    const caps = await getCapabilities()
    if (caps === undefined || !active || revision !== navigationRevision || context !== identity() || presentation !== presentationRevision || document.hidden) return
    measureWidgetSpace()
    const iframe = widgetFits.value && caps?.enabled && caps.presentation_modes?.includes('iframe')
      && caps.iframe_min_width === 576 && caps.iframe_min_height === 576
    if (iframe) { widgetFrameKey.value++; widgetOpen.value = true }
    const result = await create(iframe ? 'iframe' : 'redirect')
    if (!active || revision !== navigationRevision || context !== identity() || presentation !== presentationRevision || error.value) return
    if (result?.order_id === props.orderId) showPayment()
  } finally {
    if (context === identity()) preparing.value = false
    if (!widgetUrl.value && !busy.value) widgetOpen.value = false
  }
}
const continuePayment = async (redirect = false) => {
  const context = identity(), revision = navigationRevision, presentation = presentationRevision
  const result = await refresh()
  if (!result || !active || document.hidden || error.value || context !== identity()
    || revision !== navigationRevision || presentation !== presentationRevision) return
  if (!redirect) showPayment()
  else if (pageUrl.value) { closeWidget(true); navigatePayment(pageUrl.value) }
}
const widgetFallback = () => { void continuePayment(true) }
watch(() => [widgetUrl.value, error.value, busy.value], () => {
  if (!widgetUrl.value && !busy.value) widgetOpen.value = false
}, { flush: 'post' })
const orderPath = ref('')
const isOrderPath = (value: string) => value === `/cabinet/orders/${props.orderId}` || /^\/tracking\/[A-Za-z0-9._~-]{20,2048}$/.test(value)
watch(() => [props.orderId, props.orderPath], () => {
  const key = `shop-order-payment-order-path:${props.orderId}`
  const supplied = props.orderPath && isOrderPath(props.orderPath) ? props.orderPath : ''
  try {
    const path = supplied || sessionStorage.getItem(key) || ''
    orderPath.value = isOrderPath(path) ? path : ''
    if (supplied) sessionStorage.setItem(key, supplied)
  } catch { orderPath.value = supplied }
}, { immediate: true })
const methodChanged = computed(() => ['offline_payment_selected', 'payment_method_changed'].includes(payment.value?.reason || ''))
const settled = computed(() => Boolean(payment.value?.paid && ['accepted', 'paid_receipt_pending'].includes(payment.value.status) && (payment.value.reason !== 'order_closed' || payment.value.order?.status === 'completed')))
const pageUrl = computed(() => !error.value && !cancelled.value && !apiFailure.value && !paid.value && payment.value?.order_id === props.orderId && payment.value.status === 'waiting' && payment.value.actions?.continue_payment !== false ? safePaymentUrl(payment.value.presentation_mode === 'iframe' ? payment.value.redirect_url : payment.value.redirect_url ?? payment.value.page_url) : null)
const missingPaymentPage = computed(() => payment.value?.enabled && payment.value.status === 'waiting'
  && payment.value.actions?.continue_payment !== false && !paid.value && !pageUrl.value && !widgetUrl.value)
const paymentProblem = computed(() => apiFailure.value || presentationFailure?.value || missingPaymentPage.value)
const widgetUnavailable = (code: 'iframe_load_failed' | 'iframe_layout_unavailable') => {
  if (!widgetOpen.value) return
  iframeFailed(code)
  closeWidget(true)
}
const autoStartConsumed = ref(false)
watch(() => props.autoStart, value => {
  if (value && active) autoStartContext = { revision: navigationRevision, identity: identity() }
  else if (!value) autoStartContext = undefined
}, { flush: 'sync' })
watch(() => [props.autoStart, payment.value, busy.value, error.value] as const, () => {
  if (!active || !autoStartContext || autoStartContext.revision !== navigationRevision || autoStartContext.identity !== identity()
    || document.hidden || !props.autoStart || autoStartConsumed.value
    || busy.value || error.value || !payment.value || payment.value.paid || paid.value
    || payment.value.order_id !== props.orderId) return
  if (pageUrl.value) {
    autoStartConsumed.value = true
    showPayment()
  } else if (payment.value.enabled && payment.value.status === 'not_started' && payment.value.actions?.start !== false) {
    autoStartConsumed.value = true
    void beginPayment()
  }
}, { flush: 'post' })
const receiptUrl = computed(() => safePaymentUrl(payment.value?.receipt_url, true))
const labels = computed(() => paymentText.value.statuses)
const paymentError = computed(() => error.value === 'Не вдалося оновити оплату. Спробуйте ще раз.'
  ? paymentText.value.updateError : runtimeMessage(error.value))
const accessDenied = computed(() => errorKind?.value === 'access')
const illustrationTone = computed(() => settled.value ? 'success'
  : !cancelled.value && (paymentProblem.value || error.value || payment.value?.status === 'requires_review' || (payment.value && !payment.value.enabled && !methodChanged.value)) ? 'error' : null)
const title = computed(() => {
  if (accessDenied.value) return paymentText.value.accessTitle
  if (methodChanged.value) return paymentText.value.methodChanged
  if (settled.value) return paymentText.value.paidTitle
  if (cancelled.value) return paymentText.value.cancelledTitle
  if (payment.value?.reason === 'order_closed') return paymentText.value.closedTitle
  if (payment.value?.reason === 'payment_failed') return paymentText.value.failedTitle
  if (payment.value?.reason === 'invoice_expired') return paymentText.value.expiredTitle
  if (payment.value?.status === 'creation_failed') return paymentText.value.creationFailedTitle
  if (payment.value?.status === 'creation_unknown') return paymentText.value.creationTitle
  if (paymentProblem.value) return paymentText.value.failedTitle
  if (!payment.value && !error.value) return paymentText.value.loading
  if (payment.value?.status === 'waiting' && pageUrl.value) return paymentText.value.existingTitle
  return payment.value?.status === 'requires_review' ? paymentText.value.reviewTitle : paymentText.value.heading
})
const hint = computed(() => {
  if (accessDenied.value) return paymentText.value.accessHint
  if (!payment.value && !error.value) return ''
  if (methodChanged.value) return payment.value?.order?.payment_method === 'cash' ? paymentText.value.pickupHint : paymentText.value.methodChangedHint
  if (settled.value) return payment.value?.order?.status === 'completed' ? paymentText.value.completedHint : payment.value?.receipt_accepted ? paymentText.value.paidNext : ''
  if (cancelled.value) return paymentText.value.cancelledHint
  if (payment.value?.reason === 'order_closed') return paymentText.value.closedHint
  if (payment.value?.reason === 'payment_reversed') return paymentText.value.reversedHint
  if (apiFailure.value) return payment.value?.payment_failure?.reconciliation_required === false ? paymentText.value.unavailableForm : paymentText.value.reviewHint
  if (payment.value?.reason === 'invoice_expired') return paymentText.value.expiredHint
  if (payment.value?.reason === 'payment_failed') return paymentText.value.failedHint
  if (payment.value?.status === 'requires_review') return paymentText.value.reviewHint
  if (missingPaymentPage.value || presentationFailure?.value === 'redirect') return paymentText.value.unavailableForm
  if (presentationFailure?.value === 'iframe') return paymentText.value.widgetHint
  if (errorKind?.value === 'conflict') return paymentText.value.conflictHint
  if (error.value) return paymentText.value.connectionHint
  if (payment.value?.status === 'creation_failed') return paymentText.value.creationFailedHint
  if (payment.value?.status === 'creation_unknown') return paymentText.value.checking
  if (payment.value && !payment.value.enabled) return paymentText.value.disabled
  if (payment.value?.status === 'waiting') return paymentText.value.waitingHint
  return paymentText.value.ready
})
const changeOpen = ref(false)
const selectedMethod = ref('')
const availableMethods = computed(() => (payment.value?.available_payment_methods || []).filter(method => ['cash', 'cashOnDelivery'].includes(method)))
const canChange = computed(() => Boolean(payment.value?.actions?.change_method && payment.value.status === 'not_started'
  && Number.isSafeInteger(payment.value.revision) && (payment.value.revision || 0) >= 1 && payment.value.attempt_id === null
  && !paid.value && !error.value && !accessDenied.value && availableMethods.value.length))
const openChange = () => { selectedMethod.value = availableMethods.value[0] || ''; changeOpen.value = true }
let lastMethodSnapshot = ''
const syncMethod = () => {
  const snapshot = payment.value
  const method = snapshot?.order?.payment_method
  if (!active || error.value || accessDenied.value || snapshot?.order_id !== props.orderId
    || !methodChanged.value || !method || !['cash', 'cashOnDelivery'].includes(method)) return
  changeOpen.value = false
  const key = `${props.orderId}:${snapshot.revision}:${method}`
  if (lastMethodSnapshot === key) return
  lastMethodSnapshot = key
  emit('method-changed', method)
}
watch(payment, syncMethod, { flush: 'post' })
const confirmChange = async () => {
  const revision = navigationRevision
  const id = props.orderId
  const result = await changeMethod(selectedMethod.value)
  if (active && revision === navigationRevision && result?.order_id === id && props.orderId === id && !error.value
    && result.reason === 'offline_payment_selected' && result.order?.payment_method) {
    syncMethod()
  }
}
watch(() => [props.orderId, props.guestToken, accessDenied.value], () => { changeOpen.value = false })
const cancelOpen = ref(false)
const cancelling = ref(false)
const cancellationNotice = ref<'changed' | 'unknown' | ''>('')
const confirmedVersion = ref<NonNullable<typeof cancellationVersion.value> | null>(null)
const canCancel = computed(() => props.allowCancellation && !cancelled.value && Boolean(cancellationVersion.value))
const sameVersion = computed(() => canCancel.value && confirmedVersion.value
  && confirmedVersion.value.expected_revision === cancellationVersion.value?.expected_revision
  && confirmedVersion.value.expected_attempt_id === cancellationVersion.value?.expected_attempt_id)
const openCancellation = () => {
  if (!canCancel.value || busy.value || preparing.value || !cancellationVersion.value) return
  confirmedVersion.value = { ...cancellationVersion.value }
  cancellationNotice.value = ''
  cancelOpen.value = true
}
const confirmCancellation = async () => {
  const version = confirmedVersion.value
  if (!version || !sameVersion.value || cancelling.value || busy.value) return
  const context = identity(), navigation = navigationRevision
  const isCurrent = () => active && context === identity() && navigation === navigationRevision
  cancelling.value = true
  try {
    const result = await cancelPayment(version)
    if (!isCurrent() || accessDenied.value) return
    if (result?.order_id === props.orderId) {
      cancelOpen.value = false
      if (!cancelled.value) await refresh()
    } else if (error.value) {
      cancellationNotice.value = errorKind.value === 'conflict' ? 'changed' : 'unknown'
      confirmedVersion.value = null
      const fresh = await refresh()
      if (isCurrent() && fresh?.order_id === props.orderId && !cancelled.value) emit('order-status-changed')
    }
  } finally {
    if (context === identity()) cancelling.value = false
  }
}
watch(() => [identity(), accessDenied.value], () => {
  cancelOpen.value = false
  cancelling.value = false
  confirmedVersion.value = null
  cancellationNotice.value = ''
})
watch(cancelled, (value) => {
  if (!value || !active || !props.allowCancellation) return
  cancelOpen.value = false
  emit('order-status-changed')
})
const restoreCancellationFocus = () => {
  if (active && cancelled.value && document.activeElement === document.body) {
    paymentRoot.value?.querySelector<HTMLElement>('.order-payment__title')?.focus({ preventScroll: true })
  }
}
const amount = computed(() => {
  const minor = payment.value?.amount_minor
  if (typeof minor !== 'number' || !Number.isSafeInteger(minor) || minor < 0) return ''
  return new Intl.NumberFormat(paymentText.value.order === 'Order' ? 'en-GB' : 'uk-UA', { style: 'currency', currency: 'UAH' }).format(minor / 100)
})
</script>

<template>
  <section ref="paymentRoot" class="order-payment soft-surface" :class="{ 'order-payment--paid': settled }" :aria-label="paymentText.label" :aria-busy="busy">
    <div class="order-payment__context">
      <span :data-testid="primaryHeading ? 'order-number' : undefined">{{ paymentText.order }} № {{ orderId }}</span>
      <strong v-if="amount">{{ amount }}</strong>
    </div>
    <div class="order-payment__heading">
      <component :is="primaryHeading ? 'h1' : 'h2'" class="order-payment__title" :tabindex="primaryHeading || allowCancellation ? -1 : undefined">{{ title }}</component>
      <span v-if="illustrationTone" class="order-payment__illustration"><PaymentStatusIllustration :tone="illustrationTone" /></span>
    </div>
    <p v-if="cancelled" class="order-payment__status" role="status">{{ paymentText.cancelledHint }}</p>
    <p v-else-if="payment && !settled && !['creation_unknown', 'creation_failed'].includes(payment.status)" class="order-payment__status" role="status">{{ labels[payment.status] || paymentText.statuses.requires_review }}</p>
    <p v-if="hint && !cancelled" class="order-payment__hint">{{ hint }}</p>
    <p v-if="settled && !payment?.receipt_accepted" class="order-payment__hint">{{ paymentText.receiptPending }}</p>
    <div class="order-payment__actions">
      <BaseButton v-if="payment?.enabled && payment.status === 'not_started' && payment.actions?.start !== false && !paid && !cancelled && !apiFailure && !accessDenied && !error" :disabled="busy || preparing" @click="beginPayment">{{ paymentText.create }}</BaseButton>
      <BaseButton v-if="((widgetUrl && widgetFits) || pageUrl) && !accessDenied && !error" :disabled="busy || preparing" @click="continuePayment()">{{ paymentText.pay }}</BaseButton>
      <BaseButton v-if="receiptUrl && payment?.receipt_accepted && !accessDenied" :href="receiptUrl" target="_blank" rel="noopener noreferrer">{{ paymentText.receipt }}</BaseButton>
      <BaseButton variant="borderless" :disabled="busy" @click="refresh">{{ paymentText.refresh }}</BaseButton>
      <BaseButton v-if="canChange" variant="borderless" :disabled="busy" @click="openChange">{{ paymentText.changeMethod }}</BaseButton>
      <BaseButton v-if="canCancel" variant="text" :disabled="busy || preparing || cancelling" @click="openCancellation">{{ paymentText.refusePayment }}</BaseButton>
      <BaseButton v-if="orderPath && !accessDenied && (!resumeGuest || !hasGuestCapability())" :to="orderPath" variant="borderless">{{ paymentText.viewOrder }}</BaseButton>
      <CustomerAuthDialog v-if="accessDenied" :label="paymentText.signIn" />
      <BaseButton v-if="error || payment?.actions?.contact_support || (!cancelled && (paymentProblem || payment?.status === 'requires_review' || (payment && !payment.enabled && !methodChanged)))" to="/contacts" variant="text">{{ paymentText.contact }}</BaseButton>
    </div>
    <p v-if="!methodChanged && !cancelled && (pageUrl || payment?.status === 'not_started')" class="order-payment__security">{{ paymentText.protected }}</p>
    <p v-if="error" class="order-payment__error" role="alert">{{ paymentError }}</p>
    <RegisteredModal name="monoPayment" :model-value="widgetOpen" :embed-url="widgetUrl" :frame-key="widgetFrameKey"
      :busy="busy" :redirect-url="pageUrl" @update:model-value="updateWidgetOpen" @fallback="widgetFallback" @unavailable="widgetUnavailable" @closed="widgetClosed" />
    <RegisteredModal name="paymentMethod" v-model="changeOpen" type="bottom">
      <template #header-title>{{ paymentText.changeTitle }}</template>
      <div class="order-payment__method-form">
        <p>{{ paymentText.changeHint }}</p>
        <BaseRadio v-for="method in availableMethods" :key="method" :id="`order-${orderId}-${method}`" v-model="selectedMethod" :name="`order-${orderId}-payment-method`" :value="method" :label="method === 'cash' ? paymentText.pickupCash : paymentText.cash" :disabled="busy || !canChange" />
        <p v-if="error" role="alert">{{ errorKind === 'conflict' ? paymentText.conflictHint : paymentError }}</p>
        <BaseButton v-if="error" variant="borderless" :disabled="busy" @click="refresh">{{ paymentText.refresh }}</BaseButton>
        <BaseButton :disabled="busy || !canChange || !availableMethods.includes(selectedMethod)" @click="confirmChange">{{ paymentText.confirmChange }}</BaseButton>
        <BaseButton variant="text" :disabled="busy" @click="changeOpen = false">{{ paymentText.cancel }}</BaseButton>
      </div>
    </RegisteredModal>
    <RegisteredModal name="paymentCancellation" v-model="cancelOpen" type="bottom" manage-focus :block-close="cancelling" @after-leave="restoreCancellationFocus">
      <template #header-title>{{ paymentText.refusePayment }}</template>
      <div class="order-payment__method-form">
        <p>{{ paymentText.refuseHint }}</p>
        <p v-if="cancellationNotice === 'unknown'" role="alert">{{ paymentText.refusalUnknown }}</p>
        <p v-else-if="cancellationNotice === 'changed' || (!sameVersion && !cancelling)" role="alert">{{ paymentText.refusalChanged }}</p>
        <BaseButton variant="borderless" :disabled="cancelling" @click="cancelOpen = false">{{ paymentText.cancel }}</BaseButton>
        <BaseButton :disabled="busy || cancelling || !sameVersion" @click="confirmCancellation">{{ paymentText.confirmRefusal }}</BaseButton>
      </div>
    </RegisteredModal>
  </section>
</template>

<style scoped>
.order-payment {
  display: grid;
  min-width: 0;
  gap: 1rem;
  padding: clamp(1rem, 3vw, 2rem);
}
.order-payment--paid .order-payment__title { color: #166534; }
.order-payment__context { display: flex; flex-wrap: wrap; justify-content: space-between; gap: .5rem 1rem; font-size: .875rem; }
.order-payment__heading { display: flex; align-items: center; gap: .75rem; }
.order-payment__illustration { flex: none; width: 64px; height: 64px; display: grid; place-items: center; }
.order-payment__title { flex: 1; min-width: 0; font-size: 1.5rem; font-weight: 800; line-height: 1.2; overflow-wrap: anywhere; }
.order-payment__title[tabindex="-1"]:focus { outline: none; }
.order-payment__status { font-weight: 700; }
.order-payment__hint { color: #525252; line-height: 1.6; }
.order-payment__actions { display: flex; flex-wrap: wrap; gap: .75rem; }
.order-payment__actions > * { max-width: 100%; }
.order-payment__security { color: #737373; font-size: .75rem; line-height: 1.5; }
.order-payment__error { color: #a16207; line-height: 1.5; }
.order-payment__method-form { display: grid; gap: 1rem; line-height: 1.5; }
@media (max-width: 575px) {
  .order-payment__illustration { width: 56px; height: 56px; }
  .order-payment__actions { display: grid; }
  .order-payment__actions > * { width: 100%; }
}
</style>
