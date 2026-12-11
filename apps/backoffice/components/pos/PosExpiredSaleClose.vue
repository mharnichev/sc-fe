<script setup lang="ts">
import { ArrowPathIcon, ArchiveBoxArrowDownIcon } from '@heroicons/vue/24/outline'
import { posExpiredClosure } from '~/composables/usePosSale'
import type { PosCheckout, PosSaleDetail } from '~/types/posSale'
import { parseSalesIntent, salesErrorDetail, salesIntentStorageKey } from '~/utils/orderSales'
import type { SalesIntent } from '~/utils/orderSales'

type CloseSale = PosSaleDetail | PosCheckout
const props = defineProps<{ sale: CloseSale; checkoutId?: string; reading: boolean; readDetail: (id: number) => Promise<CloseSale | null> }>()
type CloseRequest = { expected_revision: number }
type CloseResult = { order_id: number; revision: number; status?: 'cancelled'; order_status?: 'cancelled' }
const api = useApi({ logoutOnUnauthorized: false })
const auth = useAuthStore()
const actor = computed(() => {
  const user = auth.user
  if (!user?.is_active || !auth.isAuthenticated) return null
  if (props.checkoutId) return props.sale.employee.user_id === user.id
    && (user.is_superuser || (user.can_record_sales === true && user.can_accept_qr_payments === true)) ? user.id : null
  return user.is_superuser ? user.id : null
})
const keyFor = (userId: number, orderId: number) => props.checkoutId
  ? salesIntentStorageKey(userId, 'pos-close-checkout', props.checkoutId)
  : salesIntentStorageKey(userId, 'pos-close-expired-unpaid', String(orderId))
const scope = computed(() => actor.value ? keyFor(actor.value, props.sale.order_id) : '')
const pending = shallowRef<SalesIntent<CloseRequest> | null>(null)
const storageError = ref(false)
const busy = ref(false)
const feedback = shallowRef<{ tone: 'warning' | 'danger'; message: string } | null>(null)
const outcomeStatus = ref<HTMLElement | null>(null)
let active = true
onScopeDispose(() => { active = false })

const uuidV4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const readPending = (key: string) => {
  const raw = localStorage.getItem(key)
  if (raw === null) return null
  const saved = parseSalesIntent<CloseRequest>(raw)
  if (!saved || !uuidV4.test(saved.key) || Object.keys(saved.body).length !== 1
      || !Number.isSafeInteger(saved.body.expected_revision) || saved.body.expected_revision < 1) {
    throw new Error('Invalid saved close request')
  }
  return saved
}

const syncPending = () => {
  if (!scope.value) return
  try {
    pending.value = readPending(scope.value)
    storageError.value = false
  } catch {
    storageError.value = true
  }
}
const storageChanged = (event: StorageEvent) => {
  if (event.key === scope.value || event.key === null) syncPending()
}
onMounted(() => {
  syncPending()
  window.addEventListener('storage', storageChanged)
})
onBeforeUnmount(() => window.removeEventListener('storage', storageChanged))

const canClose = (sale: CloseSale) => props.checkoutId
  ? sale.checkout_id === props.checkoutId && sale.actions.can_close === true && sale.payment.confirmed_at === null
    && ['pending', 'expired'].includes(sale.payment.status) && sale.receipt.status === 'not_requested'
  : 'can_check_expired_close' in sale && sale.can_check_expired_close === true
const maySubmit = computed(() => canClose(props.sale)
  && (!pending.value || pending.value.body.expected_revision === props.sale.revision))
const quarantined = (sale: CloseSale) => sale.order_status === 'cancelled'
  && sale.blocking_reasons.includes('master_mono_closed_conflict')
const provedClosed = (sale: CloseSale) => quarantined(sale) || posExpiredClosure(sale) || (
  !props.checkoutId && sale.order_status === 'cancelled' && sale.payment.invoice_id === null && sale.payment.status === 'expired'
)

const outcome = computed(() => quarantined(props.sale)
  ? 'Продаж закрито. Нові дані про оплату потребують звірки.'
  : provedClosed(props.sale) ? 'Продаж закрито. Резерв товару знято.' : '')

watch(outcome, async value => {
  if (!value || !busy.value) return
  await nextTick()
  outcomeStatus.value?.focus()
})

const run = async () => {
  const userId = actor.value
  if (!userId || props.reading || busy.value || storageError.value) return
  const shown = props.sale
  const startedScope = scope.value
  const session = auth.sessionRevision
  const shownKey = pending.value?.key
  const allowSubmit = maySubmit.value
  const current = () => active && startedScope === scope.value && auth.sessionRevision === session
  feedback.value = null
  if (!navigator.locks) {
    feedback.value = { tone: 'warning', message: 'Відкрийте продаж в актуальному браузері для безпечної перевірки.' }
    return
  }

  busy.value = true
  try {
    await navigator.locks.request(`sc-pos:v1:${userId}`, { ifAvailable: true }, async lock => {
      if (!current()) return
      if (!lock) {
        feedback.value = { tone: 'warning', message: 'В іншій вкладці вже триває дія з продажем. Дочекайтеся завершення.' }
        return
      }
      let saved = readPending(startedScope)
      pending.value = saved
      const acceptClose = (sale: CloseSale) => {
        if (!provedClosed(sale)) return false
        if (saved && sale.revision > saved.body.expected_revision && readPending(startedScope)?.key === saved.key) {
          localStorage.removeItem(startedScope)
          pending.value = null
        }
        return true
      }

      const fresh = await props.readDetail(shown.order_id)
      if (!current() || !fresh || fresh.order_id !== shown.order_id) return
      if (acceptClose(fresh)) return
      if (!allowSubmit || saved?.key !== shownKey || !canClose(fresh)
          || !Number.isSafeInteger(fresh.revision) || fresh.revision < 1
          || fresh.revision !== shown.revision || (saved && saved.body.expected_revision !== fresh.revision)) {
        feedback.value = { tone: 'warning', message: 'Стан продажу змінився або запит уже збережено в іншій вкладці. Перевірте деталі.' }
        return
      }
      if (!saved) {
        saved = { key: crypto.randomUUID(), body: { expected_revision: fresh.revision } }
        localStorage.setItem(startedScope, JSON.stringify(saved))
        pending.value = saved
      }

      let rejectedProof = false
      let verificationUnavailable = false
      try {
        const endpoint = props.checkoutId
          ? `/backoffice/pos/checkouts/${props.checkoutId}/close`
          : `/backoffice/master-mono/orders/${shown.order_id}/close-expired-unpaid`
        const result = await api<CloseResult>(endpoint, {
          method: 'POST', body: saved.body, headers: { 'Idempotency-Key': saved.key }, retry: 0,
        })
        if (result.order_id !== shown.order_id || (props.checkoutId ? result.order_status : result.status) !== 'cancelled'
            || !Number.isSafeInteger(result.revision) || result.revision <= saved.body.expected_revision) {
          throw new Error('Invalid close response')
        }
      } catch (cause) {
        const { code } = salesErrorDetail(cause)
        verificationUnavailable = code === 'master_mono_close_verification_unavailable'
        rejectedProof = code === 'master_mono_close_unpaid_unproven' || code === 'master_mono_close_fiscal_unproven'
      }
      if (!current()) return
      const after = await props.readDetail(shown.order_id)
      if (!current()) return
      if (after?.order_id === shown.order_id && acceptClose(after)) return
      feedback.value = {
        tone: rejectedProof ? 'warning' : 'danger',
        message: rejectedProof
          ? (props.checkoutId ? 'Mono не підтвердив, що рахунок прострочено без оплати й чека. Продаж залишається відкритим.' : 'Перевірка mono та чека не підтвердила умови закриття.')
          : verificationUnavailable ? 'Перевірка в mono тимчасово недоступна. Продаж залишається відкритим.'
            : 'Закриття не підтверджено. Запит збережено. Перед повтором перевіримо поточний стан.',
      }
    })
  } catch {
    if (!current()) return
    syncPending()
    feedback.value = { tone: 'danger', message: 'Не вдалося виконати перевірку. Перечитайте стан продажу перед наступною дією.' }
  } finally {
    if (active) busy.value = false
  }
}
</script>

<template>
  <BaseCard v-if="actor && (canClose(sale) || pending || outcome)" as="section" variant="subtle" padding="sm" class="space-y-2" aria-label="Закрити продаж">
    <h3 class="flex items-center gap-2 text-sm font-semibold">
      <ArchiveBoxArrowDownIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
      Закрити продаж
    </h3>
    <div v-if="outcome" ref="outcomeStatus" tabindex="-1">
      <BaseNotice :tone="quarantined(sale) ? 'warning' : 'success'" role="status">{{ outcome }}</BaseNotice>
    </div>
    <BaseNotice v-if="storageError || feedback" :tone="storageError ? 'danger' : feedback?.tone" role="alert">
      {{ storageError ? 'Збережений запит недоступний. Закриття заблоковано.' : feedback?.message }}
    </BaseNotice>
    <BaseNotice v-else-if="!outcome" tone="info">
      <p>Сервер спочатку звірить стан рахунку в mono та наявність чека. Резерв звільниться, лише якщо підтверджено, що рахунок прострочено, оплати й чека немає.</p>
      <p v-if="pending">Є збережений запит для цього продажу.</p>
    </BaseNotice>
    <div v-if="!outcome || pending" class="flex pt-1">
      <BaseButton type="button" :variant="maySubmit ? 'danger-outline' : 'neutral'" size="lg" :block="!!checkoutId" :loading="busy" :disabled="reading || storageError" @click="run">
        <component :is="!maySubmit || pending ? ArrowPathIcon : ArchiveBoxArrowDownIcon" class="h-4 w-4 shrink-0" aria-hidden="true" />
        {{ !maySubmit ? 'Перечитати стан закриття' : pending ? 'Перевірити стан і повторити запит' : checkoutId ? 'Перевірити й закрити' : 'Перевірити й закрити продаж' }}
      </BaseButton>
    </div>
  </BaseCard>
</template>
