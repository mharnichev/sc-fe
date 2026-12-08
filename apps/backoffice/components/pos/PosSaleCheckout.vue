<script setup lang="ts">
import { CheckCircleIcon, PhotoIcon, ArrowPathIcon, DocumentTextIcon, ClockIcon, QrCodeIcon, ShoppingBagIcon, MagnifyingGlassIcon } from '@heroicons/vue/24/outline'
import type { PosCheckout } from '~/types/posSale'
import { posBlockingReasons, posExpiredClosure, posMoney, posRefundClosed } from '~/composables/usePosSale'
import { qrMockCode } from '~/utils/qrMock'
const props = defineProps<{ checkout: PosCheckout; paymentUrl: string | null; automatic: boolean; canStartNew: boolean; startNewIssue: string; busy: boolean; canHandover: boolean; canRead: boolean; canVerifyInvoice: boolean; canViewHistory: boolean; canDefer: boolean; deferSale: () => Promise<boolean>; readState: () => Promise<boolean>; error: string }>()
const paymentLabels: Record<PosCheckout['payment']['status'], string> = {
  not_started: 'Не розпочато', pending: 'Очікує оплати', processing: 'Обробляється',
  paid: 'Оплачено', failed: 'Помилка оплати', expired: 'Рахунок прострочено',
  reversed: 'Платіж повернено', unknown: 'Стан не підтверджено',
}
const receiptLabels: Record<PosCheckout['receipt']['status'], string> = {
  not_requested: 'Ще не запитано', pending: 'Очікує Checkbox', accepted: 'Готовий',
  failed: 'Помилка Checkbox', requires_review: 'Потребує перевірки',
}
const review = computed(() => props.checkout.status === 'requires_review' || ['unknown','failed','expired','reversed'].includes(props.checkout.payment.status))
const expiredClosed = computed(() => posExpiredClosure(props.checkout))
const refundClosed = computed(() => posRefundClosed(props.checkout))
const closedConflict = computed(() => props.checkout.order_status === 'cancelled' && props.checkout.blocking_reasons?.includes('master_mono_closed_conflict'))
const unconfirmedInvoice = computed(() => !props.checkout.payment.invoice_id && props.checkout.blocking_reasons?.includes('creation_unknown'))
const unavailableQr = computed(() => props.checkout.status === 'awaiting_payment' && !props.paymentUrl)
const reasons = computed(() => posBlockingReasons(props.checkout.blocking_reasons))
const emit = defineEmits<{ handover: []; refresh: []; resume: []; verifyInvoice: []; newSale: [] }>()
const assetUrl = useAssetUrl(), api = useApi(), auth = useAuthStore()
const deferOpen = ref(false)
const defer = async () => {
  await props.deferSale()
  deferOpen.value = false
}
const code = computed(() => props.paymentUrl ? qrMockCode(props.paymentUrl) : null)
const failedImages = ref<number[]>([]), printBusy = ref(false), printError = ref('')
let printGeneration = 0
const blobs = new Set<string>(), popups = new Set<Window>()
watch(() => [props.checkout.checkout_id, auth.user?.id, auth.sessionRevision], () => { printGeneration++; popups.forEach(p => p.close()); popups.clear(); blobs.forEach(url => URL.revokeObjectURL(url)); blobs.clear(); printBusy.value = false; printError.value = '' }, { flush: 'sync' })
onScopeDispose(() => { printGeneration++; popups.forEach(p => p.close()); blobs.forEach(url => URL.revokeObjectURL(url)) })
const canPrint = computed(() => !props.error && !!auth.user?.is_active && auth.isAuthenticated && props.checkout.payment.status === 'paid' && props.checkout.receipt.status === 'accepted' && props.checkout.receipt.pdf_url === `/api/v1/backoffice/master-mono/orders/${props.checkout.order_id}/receipt/pdf`)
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
  <BaseCard as="section" class="space-y-4" aria-label="Поточний продаж">
    <header class="flex flex-wrap items-start justify-between gap-2">
      <div>
        <p class="ui-eyebrow text-xs uppercase tracking-[0.16em]">Продаж #{{ checkout.order_id }}</p>
        <h2 class="mt-1 text-lg font-semibold">{{ (expiredClosed || refundClosed) ? 'Продаж скасовано' : code ? 'Оплата через mono' : 'Стан продажу' }}</h2>
      </div>
      <BaseBadge v-if="code" tone="accent"><QrCodeIcon class="h-4 w-4" aria-hidden="true" />Mono QR</BaseBadge>
    </header>
    <p v-if="expiredClosed" role="status" class="ui-status-info rounded-xl p-3 text-sm">Строк дії рахунку минув, оплату не отримано.</p>
    <p v-if="refundClosed" role="status" class="ui-status-info rounded-xl p-3 text-sm">Кошти повернено через Mono. Продаж закрито.</p>
    <div v-if="canStartNew" class="space-y-1.5">
      <BaseButton type="button" variant="primary" size="lg" block :loading="busy" loading-label="Перевіряємо продаж" @click="emit('newSale')">
        <MagnifyingGlassIcon class="h-5 w-5" aria-hidden="true" />Новий продаж
      </BaseButton>
      <p v-if="expiredClosed" class="text-center text-xs text-ui-secondary">Повернутися до пошуку й сканування товарів.</p>
    </div>
    <p v-if="startNewIssue" role="status" class="ui-status-warning rounded-xl p-3 text-sm">{{ startNewIssue }}</p>
    <p v-if="error" role="alert" class="ui-status-danger rounded-xl p-3 text-sm">{{ error }}</p>
    <p class="text-center text-3xl font-semibold tabular-nums">{{ posMoney(checkout.amount_minor) }}</p>
    <!-- QR is machine-readable content: fixed black modules on a white quiet zone, independent of UI theme. -->
    <figure v-if="code" class="mx-auto w-fit max-w-full text-center">
      <svg role="img" aria-label="QR для оплати mono" :viewBox="`0 0 ${code.size} ${code.size}`" class="pos-sale-qr block h-64 w-64 max-w-full rounded-lg" shape-rendering="crispEdges">
        <rect width="100%" height="100%" fill="white" /><path :d="code.path" fill="black" />
      </svg>
      <figcaption class="mt-3 text-sm text-ui-secondary">Клієнт сканує QR і сплачує через mono</figcaption>
    </figure>
    <BaseCard variant="subtle" padding="sm" class="space-y-2 text-center" aria-live="polite">
      <div v-if="checkout.payment.status === 'paid'" class="flex justify-center"><BaseBadge tone="success" size="md"><CheckCircleIcon class="h-5 w-5" aria-hidden="true" />Оплачено</BaseBadge></div>
      <p v-else-if="!expiredClosed && !refundClosed" class="font-medium">{{ paymentLabels[checkout.payment.status] || 'Стан не підтверджено' }}</p>
      <p v-if="checkout.status === 'completed' && checkout.handover.status === 'handed_over'" role="status" class="font-semibold">Продаж завершено. Товар видано.</p>
      <p v-else-if="closedConflict" role="status" class="ui-status-warning rounded-xl p-3 text-sm">Продаж скасовано. Нові дані про оплату потребують звірки.</p>
      <template v-else-if="checkout.payment.status === 'paid' && checkout.receipt.status !== 'accepted'">
        <p role="status" class="font-medium">Очікуємо чек</p>
        <p class="text-sm text-ui-secondary">Повторно платити не потрібно. Видача поки недоступна.</p>
      </template>
      <div v-else-if="canHandover" role="status" class="flex justify-center"><BaseBadge tone="success" size="md">Можна видати товар</BaseBadge></div>
      <p v-else-if="review && !expiredClosed && !refundClosed" role="status" class="ui-status-warning rounded-xl p-3 text-sm">{{ canVerifyInvoice ? 'Рахунок mono очікує перевірки' : unconfirmedInvoice ? 'Не вдалося підтвердити рахунок mono' : 'Стан оплати потребує уточнення' }}. Не просіть клієнта платити повторно.</p>
      <p v-else-if="unavailableQr && !error" role="status" class="ui-status-warning rounded-xl p-3 text-sm">QR для оплати поки недоступний. Перечитайте стан цього продажу.</p>
    </BaseCard>
    <BaseButton v-if="canVerifyInvoice" variant="primary" size="lg" block :loading="busy" @click="emit('verifyInvoice')"><ArrowPathIcon class="h-4 w-4" aria-hidden="true" />Перевірити рахунок mono</BaseButton>
    <BaseButton v-if="canRead && checkout.status === 'prepared' && !checkout.payment.invoice_id && checkout.actions.can_resume && !checkout.actions.can_verify_invoice" variant="neutral" size="lg" block :loading="busy" @click="emit('resume')">Продовжити підготовку рахунку</BaseButton>
    <BaseButton v-if="canHandover" variant="primary" size="lg" block :loading="busy" @click="emit('handover')">Товар видано</BaseButton>
    <BaseButton v-if="canDefer" variant="neutral" size="lg" block :disabled="busy" @click="deferOpen = true"><ClockIcon class="h-4 w-4" aria-hidden="true" />Відкласти продаж</BaseButton>
    <BaseModal v-model="deferOpen" compact max-width-class="max-w-md" aria-label="Відкласти продаж" :close-on-escape="!busy" :close-on-backdrop="!busy">
      <template #head="{ close }">
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-base font-semibold">Відкласти продаж #{{ checkout.order_id }}?</h3>
          <ModalCloseButton :disabled="busy" @click="close" />
        </div>
      </template>
      <template #body="{ close }">
        <div class="space-y-3">
          <p class="text-sm text-ui-secondary">Він залишиться у вкладці «Мої продажі». Рахунок і резерв не скасовуються.</p>
          <p class="text-sm font-medium">Не просіть клієнта платити повторно за цей продаж.</p>
          <div class="grid gap-2 sm:flex sm:justify-end">
            <BaseButton variant="ghost" size="lg" :disabled="busy" @click="close">Залишитися</BaseButton>
            <BaseButton variant="primary" size="lg" :loading="busy" @click="defer">Відкласти й відкрити пошук</BaseButton>
          </div>
        </div>
      </template>
    </BaseModal>
    <div class="flex flex-wrap justify-center gap-2">
      <BaseButton v-if="canRead && (error || review || unavailableQr)" :variant="expiredClosed ? 'ghost' : 'neutral'" size="lg" :loading="busy" @click="readState">Перечитати стан</BaseButton>
      <BaseButton v-if="canRead && !error && checkout.payment.invoice_id && checkout.actions.can_refresh && checkout.status !== 'completed' && (!automatic || review)" variant="ghost" size="lg" :loading="busy" @click="emit('refresh')"><ArrowPathIcon class="h-4 w-4" aria-hidden="true" />Оновити стан</BaseButton>
      <NuxtLink v-if="canViewHistory && review" :to="{ path: '/admin/product-sales', query: { q: String(checkout.order_id) } }" class="inline-flex min-h-11 items-center text-sm text-ui-secondary underline underline-offset-4">{{ checkout.invoice_recovery?.can_attach && checkout.actions.can_recover_invoice ? 'Звірити рахунок у продажах товарів' : 'Знайти в історії продажів' }}</NuxtLink>
      <BaseButton v-if="canPrint && checkout.status === 'completed'" variant="neutral" size="lg" :loading="printBusy" @click="print"><DocumentTextIcon class="h-5 w-5" aria-hidden="true" />Відкрити чек</BaseButton>
    </div>
    <details class="border-t border-ui pt-2">
      <summary class="min-h-11 cursor-pointer py-3 text-sm text-ui-secondary">Деталі оплати та чека</summary>
      <div class="space-y-2 text-sm text-ui-secondary">
        <p>Оплата: {{ paymentLabels[checkout.payment.status] }} · Чек: {{ receiptLabels[checkout.receipt.status] }}</p>
        <p v-for="reason in reasons" :key="reason">{{ reason }}</p>
    <PosInvoiceRecovery v-if="!canViewHistory && canRead && !error && checkout.invoice_recovery && !checkout.payment.invoice_id" :order-id="checkout.order_id" :revision="checkout.revision" :reading="busy" :read-sale="readState" :recovery="{ ...checkout.invoice_recovery, can_attach: checkout.invoice_recovery.can_attach && checkout.actions.can_recover_invoice }" />
      </div>
    </details>
    <p v-if="printError" role="alert" class="ui-status-danger rounded-xl p-3 text-sm">{{ printError }}</p>
    <details class="space-y-2 border-t border-ui pt-2" aria-label="Товари продажу">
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
  </BaseCard>
</template>
