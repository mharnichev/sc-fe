<script setup lang="ts">
import { useCommerceDialog } from '~/components/modals/commerce/useCommerceDialog'
import { ArrowRightIcon, XMarkIcon, CheckCircleIcon, PhotoIcon, ArrowPathIcon, DocumentTextIcon, ClipboardDocumentListIcon, ClockIcon, ShoppingBagIcon, MagnifyingGlassIcon } from '@heroicons/vue/24/outline'
import type { PosCheckout } from '~/types/posSale'
import { posBlockingReasons, posExpiredClosure, posMoney, posRefundClosed } from '~/composables/usePosSale'
import { qrMockCode } from '~/utils/qrMock'
const props = defineProps<{ checkout: PosCheckout; inDialog?: boolean; paymentUrl: string | null; automatic: boolean; canStartNew: boolean; startNewIssue: string; busy: boolean; canHandover: boolean; canRead: boolean; canVerifyInvoice: boolean; canViewHistory: boolean; canDefer: boolean; deferSale: () => Promise<boolean>; readState: () => Promise<boolean>; error: string }>()
const paymentLabels: Record<PosCheckout['payment']['status'], string> = {
  not_started: 'Не розпочато', pending: 'Очікує оплати', processing: 'Обробляється',
  paid: 'Оплачено', failed: 'Помилка оплати', expired: 'Рахунок прострочено',
  reversed: 'Платіж повернено', unknown: 'Стан не підтверджено',
}
const receiptLabels: Record<PosCheckout['receipt']['status'], string> = {
  not_requested: 'Ще не запитано', pending: 'Очікує підтвердження', accepted: 'Готовий',
  failed: 'Чек затримується', requires_review: 'Потребує перевірки',
}
const review = computed(() => props.checkout.status === 'requires_review' || ['unknown','failed','expired','reversed'].includes(props.checkout.payment.status))
const expiredClosed = computed(() => posExpiredClosure(props.checkout))
const refundClosed = computed(() => posRefundClosed(props.checkout))
const closedConflict = computed(() => props.checkout.order_status === 'cancelled' && props.checkout.blocking_reasons?.includes('master_mono_closed_conflict'))
const unconfirmedInvoice = computed(() => !props.checkout.payment.invoice_id && props.checkout.blocking_reasons?.includes('creation_unknown'))
const unavailableQr = computed(() => props.checkout.status === 'awaiting_payment' && !props.paymentUrl)
const waitingForPayment = computed(() => props.checkout.payment.status === 'pending')
const showUnavailableQr = computed(() => unavailableQr.value && !props.error && (!props.inDialog || props.canRead))
const showPaymentCard = computed(() => waitingForPayment.value
  ? review.value || showUnavailableQr.value
  : (!expiredClosed.value && !refundClosed.value) || props.checkout.payment.status === 'paid' || closedConflict.value)
const reasons = computed(() => posBlockingReasons(props.checkout.blocking_reasons))
const emit = defineEmits<{ handover: []; refresh: []; resume: []; verifyInvoice: []; newSale: [] }>()
const assetUrl = useAssetUrl(), api = useApi(), auth = useAuthStore()
const DeferDialog = useCommerceDialog('pos.defer')
const DeferContent = DeferDialog.Content
const defer = async () => {
  await props.deferSale()
  DeferDialog.dismiss()
}
const code = computed(() => props.paymentUrl ? qrMockCode(props.paymentUrl) : null)
const failedImages = ref<number[]>([]), printBusy = ref(false), printError = ref('')
let printGeneration = 0
const blobs = new Set<string>(), popups = new Set<Window>()
watch(() => [props.checkout.checkout_id, auth.user?.id, auth.sessionRevision], () => { DeferDialog.dismiss(); printGeneration++; popups.forEach(p => p.close()); popups.clear(); blobs.forEach(url => URL.revokeObjectURL(url)); blobs.clear(); printBusy.value = false; printError.value = '' }, { flush: 'sync' })
onScopeDispose(() => { printGeneration++; popups.forEach(p => p.close()); blobs.forEach(url => URL.revokeObjectURL(url)) })
const canPrint = computed(() => !props.error && !!auth.user?.is_active && auth.isAuthenticated && props.checkout.payment.status === 'paid' && props.checkout.receipt.status === 'accepted' && props.checkout.receipt.pdf_url === `/api/v1/backoffice/master-mono/orders/${props.checkout.order_id}/receipt/pdf`)
const canRefresh = computed(() => props.canRead && !props.error && !!props.checkout.payment.invoice_id
  && props.checkout.actions.can_refresh && props.checkout.status !== 'completed' && (!props.automatic || review.value))
const canReadSaved = computed(() => props.canRead && (!!props.error || review.value || unavailableQr.value))
const showRefresh = computed(() => canRefresh.value && !canReadSaved.value)
const waitingForReceipt = computed(() => props.checkout.payment.status === 'paid' && props.checkout.receipt.status !== 'accepted')
const showReceipt = computed(() => canPrint.value && (props.inDialog || props.checkout.status === 'completed'))
const print = async () => {
  if (!canPrint.value || printBusy.value) return
  const generation = printGeneration, orderId = props.checkout.order_id
  const popup = window.open('about:blank', '_blank')
  if (!popup) { printError.value = 'Дозвольте відкриття вікна чека.'; return }
  popup.opener = null; popups.add(popup); printBusy.value = true; printError.value = ''
  try {
    const blob = await api<Blob>(`/backoffice/master-mono/orders/${orderId}/receipt/pdf`, { responseType: 'blob', retry: 0, cache: 'no-store' })
    if (generation !== printGeneration) { popup.close(); return }
    if (!(blob instanceof Blob) || blob.type.split(';')[0] !== 'application/pdf') throw new Error('invalid receipt')
    const url = URL.createObjectURL(blob); blobs.add(url); popup.location.replace(url)
  } catch { popup.close(); if (generation === printGeneration) printError.value = 'Чек поки недоступний. Спробуйте пізніше.' }
  finally { if (generation === printGeneration) printBusy.value = false }
}
</script>
<template>
  <div v-if="canStartNew" class="space-y-1.5">
    <BaseButton type="button" variant="primary" size="lg" block :loading="busy" loading-label="Перевіряємо продаж" @click="emit('newSale')">
      <MagnifyingGlassIcon class="h-5 w-5" aria-hidden="true" />Новий продаж
    </BaseButton>
    <p v-if="expiredClosed" class="text-center text-xs text-ui-secondary">Повернутися до пошуку й сканування товарів.</p>
  </div>
  <BaseCard as="section" class="space-y-4" aria-label="Поточний продаж">
    <header v-if="!inDialog || code" class="flex flex-wrap items-start justify-between gap-2">
      <div>
        <p v-if="!inDialog" class="ui-eyebrow text-xs uppercase tracking-[0.16em]">Продаж #{{ checkout.order_id }}</p>
        <h2 class="mt-1 text-lg font-semibold">{{ (expiredClosed || refundClosed) ? 'Продаж скасовано' : code ? 'Оплата через mono' : 'Стан продажу' }}</h2>
      </div>
    </header>
    <BaseNotice v-if="expiredClosed" tone="warning" role="status">Строк дії рахунку минув, <strong class="font-semibold text-[var(--bo-warning-text)]">оплату не отримано</strong>.</BaseNotice>
    <BaseNotice v-if="refundClosed" tone="info" role="status">Кошти повернено через Mono. Продаж закрито.</BaseNotice>
    <BaseNotice v-if="startNewIssue" role="status" tone="warning">{{ startNewIssue }}</BaseNotice>
    <BaseNotice v-if="error" role="alert" tone="danger">{{ error }}</BaseNotice>
    <p class="text-center text-3xl font-semibold tabular-nums">{{ posMoney(checkout.amount_minor) }}</p>
    <!-- QR is machine-readable content: fixed black modules on a white quiet zone, independent of UI theme. -->
    <figure v-if="code" class="mx-auto w-fit max-w-full text-center">
      <svg role="img" aria-label="QR для оплати mono" :viewBox="`0 0 ${code.size} ${code.size}`" class="pos-sale-qr block h-64 w-64 max-w-full rounded-lg" shape-rendering="crispEdges">
        <rect width="100%" height="100%" fill="white" /><path :d="code.path" fill="black" />
      </svg>
      <figcaption class="mt-3 text-sm text-ui-secondary">Клієнт сканує QR і сплачує через mono</figcaption>
    </figure>
    <BaseNotice v-if="waitingForPayment" tone="warning" role="status">
      <BaseLoader v-if="code && automatic && checkout.poll_after_ms > 0 && !inDialog && !error && !review" size="sm" inline label-class="font-medium text-ui-primary" label="Перевіряємо оплату автоматично" />
      <template v-else>{{ paymentLabels.pending }}</template>
    </BaseNotice>
    <BaseCard v-if="showPaymentCard" variant="subtle" padding="sm" class="space-y-2 text-center" :class="{ 'pos-paid-status': checkout.payment.status === 'paid' }" aria-live="polite">
      <Transition appear enter-active-class="motion-safe:transition motion-safe:duration-200" enter-from-class="motion-safe:scale-90 motion-safe:opacity-0">
        <div v-if="checkout.payment.status === 'paid'" class="flex justify-center"><BaseBadge tone="success" size="md"><CheckCircleIcon class="h-6 w-6" aria-hidden="true" />Оплачено</BaseBadge></div>
      </Transition>
      <p v-if="checkout.payment.status !== 'paid' && !waitingForPayment && !expiredClosed && !refundClosed" class="font-medium">{{ paymentLabels[checkout.payment.status] || 'Стан не підтверджено' }}</p>
      <p v-if="checkout.status === 'completed' && checkout.handover.status === 'handed_over'" role="status" class="font-semibold">Продаж завершено. Товар видано.</p>
      <BaseNotice v-else-if="closedConflict" role="status" tone="warning">Продаж скасовано. Нові дані про оплату потребують звірки.</BaseNotice>
      <template v-else-if="waitingForReceipt">
        <BaseLoader v-if="checkout.receipt.status === 'pending'" inline size="sm" label="Очікуємо чек" label-class="font-medium text-ui-primary" />
        <p v-else role="status" class="font-medium">{{ checkout.receipt.status === 'failed' ? 'Чек затримується' : 'Очікуємо чек' }}</p>
        <p class="text-sm text-ui-secondary">Повторно платити не потрібно. Видача поки недоступна.</p>
      </template>
      <p v-else-if="canHandover" role="status" class="text-sm font-medium">Можна видати товар</p>
      <BaseNotice v-else-if="review && checkout.payment.status === 'paid'" role="status" tone="warning">Продаж потребує перевірки. Повторно платити не потрібно. Видача поки недоступна.</BaseNotice>
      <BaseNotice v-else-if="review && !expiredClosed && !refundClosed" role="status" tone="warning">{{ canVerifyInvoice ? 'Рахунок mono очікує перевірки' : unconfirmedInvoice ? 'Не вдалося підтвердити рахунок mono' : 'Оплату не підтверджено' }}. Не просіть клієнта платити повторно.</BaseNotice>
      <BaseNotice v-else-if="showUnavailableQr" role="status" tone="warning">QR для оплати поки недоступний. Оновіть дані продажу.</BaseNotice>
    </BaseCard>
    <BaseButton v-if="canVerifyInvoice" variant="primary" size="lg" block :loading="busy" @click="emit('verifyInvoice')"><ArrowPathIcon class="h-4 w-4" aria-hidden="true" />Перевірити оплату</BaseButton>
    <BaseButton v-if="canRead && checkout.status === 'prepared' && !checkout.payment.invoice_id && checkout.actions.can_resume && !checkout.actions.can_verify_invoice" variant="neutral" size="lg" block :loading="busy" @click="emit('resume')"><ArrowRightIcon class="h-4 w-4 shrink-0" aria-hidden="true" />Продовжити підготовку рахунку</BaseButton>
    <DeferContent compact max-width-class="max-w-md" dialog-label="Відкласти продаж" :busy="busy">
      <template #head="{ close }">
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-base font-semibold">Відкласти продаж #{{ checkout.order_id }}?</h3>
          <ModalCloseButton :disabled="busy" @click="close" />
        </div>
      </template>
      <template #body="{ close }">
        <div class="space-y-3">
          <p class="text-sm text-ui-secondary">Він залишиться у вкладці «Відкриті». Рахунок і резерв не скасовуються.</p>
          <p class="text-sm font-medium">Новий рахунок створюйте лише для іншої покупки. Для цієї відкрийте наявний продаж.</p>
          <div class="grid gap-2 sm:flex sm:justify-end">
            <BaseButton variant="danger-outline" size="lg" :disabled="busy" @click="close"><XMarkIcon class="h-4 w-4 shrink-0" aria-hidden="true" />Залишитися</BaseButton>
            <BaseButton variant="primary" size="lg" :loading="busy" @click="defer"><ClockIcon class="h-4 w-4 shrink-0" aria-hidden="true" />Відкласти й відкрити пошук</BaseButton>
          </div>
        </div>
      </template>
    </DeferContent>
    <div v-if="canDefer || canReadSaved" class="grid gap-2" :class="{ 'grid-cols-2': canReadSaved && (canDefer || canRefresh) }">
      <BaseButton v-if="canDefer" variant="neutral" size="lg" block class="ui-status-warning !px-2" :class="{ 'col-span-2': canReadSaved && canRefresh }" :disabled="busy" @click="DeferDialog.show(checkout.checkout_id)"><ClockIcon class="h-4 w-4 shrink-0" aria-hidden="true" /><span class="whitespace-nowrap">{{ canReadSaved && !canRefresh ? 'Відкласти' : 'Відкласти продаж' }}</span></BaseButton>
      <BaseButton v-if="canReadSaved && canRefresh" variant="neutral" size="lg" block class="!px-2" :loading="busy" @click="emit('refresh')"><ArrowPathIcon class="h-4 w-4 shrink-0" aria-hidden="true" />Звірити оплату</BaseButton>
      <BaseButton v-if="canReadSaved" :variant="expiredClosed ? 'ghost' : 'neutral'" size="lg" block class="!px-2" :loading="busy" @click="readState"><ClipboardDocumentListIcon class="h-4 w-4 shrink-0" aria-hidden="true" /><span class="whitespace-nowrap">{{ canRefresh || canDefer ? 'Дані продажу' : 'Оновити' }}</span></BaseButton>
    </div>
    <div v-if="canViewHistory && review" class="flex flex-wrap justify-center gap-2">
      <NuxtLink :to="{ path: '/admin/product-sales', query: { q: String(checkout.order_id) } }" class="inline-flex min-h-11 items-center text-sm text-ui-secondary underline underline-offset-4">{{ checkout.invoice_recovery?.can_attach && checkout.actions.can_recover_invoice ? 'Звірити рахунок у продажах товарів' : 'Знайти в історії продажів' }}</NuxtLink>
    </div>
    <details :open="inDialog || undefined" class="border-t border-ui pt-2">
      <summary class="min-h-11 cursor-pointer py-3 text-sm text-ui-secondary">Деталі оплати та чека</summary>
      <div class="space-y-2 text-sm text-ui-secondary">
        <p>Оплата: {{ paymentLabels[checkout.payment.status] }} · Чек: {{ receiptLabels[checkout.receipt.status] }}</p>
        <p v-for="reason in reasons" :key="reason">{{ reason }}</p>
    <PosInvoiceRecovery v-if="!canViewHistory && canRead && !error && checkout.invoice_recovery && !checkout.payment.invoice_id" :order-id="checkout.order_id" :revision="checkout.revision" :reading="busy" :read-sale="readState" :recovery="{ ...checkout.invoice_recovery, can_attach: checkout.invoice_recovery.can_attach && checkout.actions.can_recover_invoice }" />
      </div>
    </details>
    <BaseNotice v-if="printError" role="alert" tone="danger">{{ printError }}</BaseNotice>
    <details :open="inDialog || undefined" class="space-y-2 border-t border-ui pt-2" aria-label="Товари продажу">
      <summary class="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold"><ShoppingBagIcon class="h-4 w-4 text-ui-secondary" aria-hidden="true" />Товари · {{ checkout.items.length }}</summary>
      <ul class="divide-y divide-ui">
        <li v-for="(item, index) in checkout.items" :key="index" class="flex items-center gap-3 py-2">
          <img v-if="item.image_url && !failedImages.includes(item.product_id)" :src="assetUrl(item.image_url)" alt="" class="h-10 w-10 shrink-0 rounded-lg bg-ui-subtle object-contain" @error="failedImages.push(item.product_id)">
          <PhotoIcon v-else class="h-10 w-10 shrink-0 text-ui-muted" aria-hidden="true" />
          <div class="min-w-0 flex-1">
            <p class="break-words text-sm font-medium">{{ item.name }}</p>
            <p class="text-xs text-ui-secondary">{{ item.variant_label ? `${item.variant_label} · ` : '' }}{{ item.quantity }} шт.</p>
          </div>
          <p class="shrink-0 text-sm tabular-nums">{{ posMoney(item.total_minor) }}</p>
        </li>
      </ul>
    </details>
    <BaseButton v-if="canHandover" variant="primary" size="lg" block :loading="busy" @click="emit('handover')"><CheckCircleIcon class="h-4 w-4 shrink-0" aria-hidden="true" />Товар видано</BaseButton>
    <div v-if="showRefresh || showReceipt" class="grid gap-2" :class="{ 'grid-cols-2': showRefresh && showReceipt }">
      <BaseButton v-if="showRefresh" variant="primary" size="lg" block class="!px-2" :loading="busy" @click="emit('refresh')"><ArrowPathIcon class="h-4 w-4" aria-hidden="true" />Оновити стан</BaseButton>
      <BaseButton v-if="showReceipt" variant="neutral" size="lg" block class="!px-2" :loading="printBusy" @click="print"><DocumentTextIcon class="h-5 w-5" aria-hidden="true" />Відкрити чек</BaseButton>
    </div>
  </BaseCard>
</template>

<style scoped>
.pos-paid-status {
  background: linear-gradient(135deg, var(--bo-success-surface), transparent 78%), var(--bo-surface);
}
</style>
