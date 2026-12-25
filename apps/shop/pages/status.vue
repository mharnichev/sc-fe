<script setup lang="ts">
definePageMeta({ layout: false })
type Shipment = { status: string, ttn: string | null, np_tracking_url: string | null }
type OrderStatus = {
  order_number: string, items: { name: string | null, quantity: number, line_total_minor: number }[], total_minor: number, currency: 'UAH',
  status: 'pending' | 'confirmed' | 'paid' | 'completed' | 'cancelled', payment_confirmed: boolean, receipt_available: boolean,
  refund_confirmed: boolean, parcels: string[], shipments?: Shipment[], expires_at: string | null,
}
const config = useRuntimeConfig()
const capability = useState<string>('shop-status-capability', () => '')
const result = ref<OrderStatus | null>(null)
const busy = ref(false)
const failed = ref(false)
const { locale } = useShopLocale()
const en = computed(() => locale.value === 'en')
const text = (uk: string, english: string) => en.value ? english : uk
const money = (minor: number) => new Intl.NumberFormat(en.value ? 'en-US' : 'uk-UA', { style: 'currency', currency: 'UAH' }).format(minor / 100)
const labels = computed<Record<string, string>>(() => ({ pending: text('Замовлення прийнято', 'Order accepted'), confirmed: text('Замовлення опрацьовується', 'Order processing'), paid: text('Оплату підтверджено', 'Payment confirmed'), completed: text('Замовлення завершено', 'Order completed'), cancelled: text('Замовлення скасовано', 'Order cancelled') }))
const parcelLabels = computed<Record<string, string>>(() => ({ preparing: text('Готуємо відправлення', 'Preparing shipment'), handed_over: text('Передано перевізнику', 'Handed to carrier'), in_transit: text('У дорозі', 'In transit'), ready_for_pickup: text('Готове до отримання', 'Ready to collect'), delivered: text('Отримано', 'Delivered'), refused: text('Відмова від отримання', 'Delivery refused'), returning: text('Повертається', 'Returning'), returned: text('Повернено', 'Returned'), cancelled: text('Відправлення скасовано', 'Shipment cancelled'), requires_review: text('Уточнюємо доставку', 'Delivery under review') }))
const shipments = computed<Shipment[]>(() => result.value?.shipments ?? result.value?.parcels.map(status => ({ status, ttn: null, np_tracking_url: null })) ?? [])
const trackingLink = (shipment: Shipment) => /^\d{14}$/.test(shipment.ttn || '') && shipment.np_tracking_url === `https://novaposhta.ua/tracking/?cargo_number=${shipment.ttn}` ? shipment.np_tracking_url : undefined
let generation = 0
const load = async () => {
  if (busy.value) return
  const current = ++generation
  failed.value = false
  if (!/^[A-Za-z0-9_-]{32}$/.test(capability.value)) { result.value = null; failed.value = true; return }
  busy.value = true
  try {
    const data = await $fetch<OrderStatus>('/public/shop-status', {
      baseURL: config.public.apiBase, method: 'POST', body: { token: capability.value }, credentials: 'omit', retry: 0,
    })
    if (current === generation) result.value = data
  } catch { if (current === generation) { result.value = null; failed.value = true } }
  finally { if (current === generation) busy.value = false }
}
watch(capability, () => { generation++; busy.value = false; result.value = null; if (import.meta.client) void load() }, { flush: 'sync' })
onMounted(load)
onBeforeUnmount(() => { generation++; capability.value = ''; result.value = null })
useHead({ title: () => text('Статус замовлення · Soul Cuts', 'Order status · Soul Cuts'), meta: [{ name: 'robots', content: 'noindex,nofollow,noarchive' }, { name: 'referrer', content: 'no-referrer' }],
  script: [{ key: 'private-order-status', tagPriority: 'critical', innerHTML: "if(location.pathname==='/shop/status'){window.__scOrderStatus=location.hash.slice(1);history.replaceState(history.state,'',location.pathname)}" }],
})
</script>
<template>
  <main class="private-order-status" :aria-busy="busy">
    <a href="/shop/" class="private-order-status__brand">Soul Cuts</a>
    <h1>{{ text('Статус замовлення', 'Order status') }}</h1>
    <p v-if="busy" role="status">{{ text('Перевіряємо статус…', 'Checking status…') }}</p>
    <section v-if="failed" role="alert"><h2>{{ text('Посилання недоступне', 'Link unavailable') }}</h2><p>{{ text('Перевірте посилання з повідомлення або зверніться до нас.', 'Check the link in your message or contact us.') }}</p></section>
    <template v-if="result">
      <section :aria-label="text('Перебіг замовлення', 'Order progress')">
        <p class="private-order-status__number">{{ text('Замовлення', 'Order') }} №{{ result.order_number }}</p>
        <h2>{{ labels[result.status] || text('Уточнюємо стан замовлення', 'Order under review') }}</h2>
        <ul class="private-order-status__timeline">
          <li>{{ text('Замовлення прийнято', 'Order accepted') }}</li>
          <li>{{ result.payment_confirmed ? text('Оплату підтверджено', 'Payment confirmed') : text('Підтвердження онлайн-оплати відсутнє. Для оплати при отриманні це нормально.', 'No online payment confirmation. This is normal for cash on delivery.') }}</li>
          <li v-if="result.receipt_available">{{ text('Фіскальний чек сформовано', 'Fiscal receipt issued') }}</li>
          <li v-if="result.refund_confirmed">{{ text('Підтверджено повернення коштів. Воно може бути частковим.', 'A refund is confirmed. It may be partial.') }}</li>
        </ul>
      </section>
      <section v-if="result.items?.length" :aria-label="text('Склад замовлення', 'Order items')">
        <ul class="private-order-status__items"><li v-for="(item, index) in result.items" :key="index"><span>{{ item.name || text('Товар', 'Item') }} <small>× {{ item.quantity }}</small></span><strong>{{ money(item.line_total_minor) }}</strong></li></ul>
        <p class="private-order-status__total"><span>{{ text('Разом', 'Total') }}</span><strong>{{ money(result.total_minor) }}</strong></p>
      </section>
      <section v-if="shipments.length" :aria-label="text('Доставка', 'Delivery')">
        <h2>{{ text('Доставка', 'Delivery') }}</h2>
        <article v-for="(shipment, index) in shipments" :key="index" class="private-order-status__shipment">
          <p>{{ parcelLabels[shipment.status] || text('Уточнюємо стан доставки', 'Delivery under review') }}</p>
          <template v-if="trackingLink(shipment)"><p>{{ text('ТТН', 'Tracking number') }} {{ shipment.ttn }}</p><BaseButton :href="trackingLink(shipment)" target="_blank" rel="noreferrer noopener" variant="text">{{ text('Відстежити у Новій пошті', 'Track with Nova Poshta') }}</BaseButton></template>
        </article>
      </section>
    </template>
    <BaseButton :disabled="busy" @click="load">{{ text('Оновити статус', 'Refresh status') }}</BaseButton>
    <BaseButton to="/shop/contacts" variant="text">{{ text('Зв’язатися з нами', 'Contact us') }}</BaseButton>
  </main>
</template>
<style scoped>
.private-order-status { max-width: 44rem; margin: 0 auto; padding: 32px 20px; display: grid; gap: 24px; min-height: 100dvh; align-content: start; color: #343434; }
.private-order-status__brand { font-size: 24px; font-weight: 800; }
h1 { font-size: clamp(24px, 5vw, 36px); font-weight: 800; } h2 { font-size: 20px; font-weight: 700; }
section { display: grid; gap: 16px; padding: 24px; background: var(--sc-surface-muted, #f7f7f7); } .private-order-status__number { font-size: 14px; }
.private-order-status__timeline { display: grid; gap: 12px; padding-left: 20px; list-style: disc; line-height: 1.6; }
.private-order-status__items { display: grid; gap: 16px; } .private-order-status__items li, .private-order-status__total { display: flex; justify-content: space-between; gap: 16px; }
.private-order-status__items span { min-width: 0; overflow-wrap: anywhere; } .private-order-status__items strong, .private-order-status__total strong { white-space: nowrap; }
.private-order-status__total { padding-top: 16px; border-top: 1px solid #ddd; } small { color: #666; } .private-order-status__shipment { display: grid; gap: 8px; }
@media(max-width: 480px) { section { padding: 20px 16px; } .private-order-status { padding-inline: 16px; } }
</style>
