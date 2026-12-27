<script setup lang="ts">
import { useCommerceDialog } from '~/components/modals/commerce/useCommerceDialog'
import type { ComponentPublicInstance } from 'vue'
import { BanknotesIcon, QrCodeIcon, ArrowPathIcon, ArrowRightIcon, MinusIcon, PhotoIcon, PlusIcon, ShoppingBagIcon } from '@heroicons/vue/24/outline'
import TrashIcon from '~/components/TrashIcon.vue'
import type { PosCartQuote, PosOffer } from '~/types/posSale'
import { posMoney } from '~/composables/usePosSale'

const props = defineProps<{
  rows: { offer: PosOffer; quantity: number }[]
  busy: boolean
  canPay: boolean
  cashAvailable: boolean
  editable: boolean
  quote: PosCartQuote | null
  maxQuantity: number
  paying: boolean
  error: string
}>()
const emit = defineEmits<{
  quantity: [id: number, quantity: number]
  retry: []
  pay: []
}>()

const cash = defineModel<boolean>('cash', { default: false })
const methods = computed(() => [
  { value: false, label: 'Карткою (QR)', icon: QrCodeIcon, disabled: props.paying },
  { value: true, label: 'Готівкою', icon: BanknotesIcon, disabled: props.paying },
])
watch(() => props.cashAvailable, available => { if (!available) cash.value = false })
const CartDialog = useCommerceDialog('pos.cart')
const CartContent = CartDialog.Content
const bar = ref<ComponentPublicInstance | null>(null)
const height = ref(0)
const assetUrl = useAssetUrl()
const failedImages = ref<number[]>([])
const count = computed(() => props.rows.reduce((sum, row) => sum + row.quantity, 0))
const quoteLines = computed(() => Object.fromEntries(props.quote?.items.map(item => [item.product_id, item]) || []))
const quotedRows = computed(() => props.rows.map(row => ({ ...row, quoteLine: quoteLines.value[row.offer.id] })))
watch(bar, (card, _, onCleanup) => {
  const element = card?.$el
  if (!(element instanceof HTMLElement)) return
  const measure = () => { height.value = element.getBoundingClientRect().height }
  measure()
  const observer = new ResizeObserver(measure)
  observer.observe(element)
  onCleanup(() => observer.disconnect())
}, { flush: 'post' })
watch(count, value => { if (!value) CartDialog.dismiss() })

function changeQuantity(event: MouseEvent, offer: PosOffer, quantity: number) {
  if (quantity <= 1 || quantity >= Math.min(offer.available_quantity, props.maxQuantity)) {
    const button = event.currentTarget
    if (button instanceof HTMLElement) button.closest<HTMLElement>('[role="dialog"]')?.focus()
  }
  emit('quantity', offer.id, quantity)
}
</script>

<template>
  <div v-if="count" aria-hidden="true" :style="{ height: height + 'px' }" />
  <Transition
    enter-active-class="motion-safe:transition motion-safe:duration-200 motion-safe:ease-out"
    enter-from-class="motion-safe:translate-y-2 motion-safe:opacity-0"
  >
    <BaseCard
      v-if="count"
      ref="bar"
      as="section"
      variant="surface"
      padding="none"
      aria-label="Панель кошика"
      class="pos-cart-bar fixed inset-x-0 bottom-0 z-30 mx-auto max-w-xl space-y-1.5 !rounded-b-none p-3 xl:inset-x-auto xl:w-full"
    >
      <div class="flex items-center justify-between gap-2">
        <BaseButton variant="ghost" size="lg" :aria-label="'Відкрити кошик, ' + count + ' шт.'" @click="CartDialog.show('current')">
          <ShoppingBagIcon class="h-5 w-5 shrink-0" aria-hidden="true" />
          <Transition enter-active-class="motion-safe:transition motion-safe:duration-200" enter-from-class="motion-safe:scale-90 motion-safe:opacity-50">
            <span :key="count">Кошик · {{ count }} шт.</span>
          </Transition>
        </BaseButton>
        <Transition enter-active-class="motion-safe:transition motion-safe:duration-200" enter-from-class="motion-safe:translate-y-1 motion-safe:opacity-50">
          <span v-if="quote" :key="quote.amount_minor" aria-live="polite" class="shrink-0 text-base font-semibold tabular-nums">{{ posMoney(quote.amount_minor) }}</span>
        </Transition>
        <BaseLoader v-if="!quote && busy && !CartDialog.active.value" inline size="sm" label="Рахуємо суму" />
      </div>
      <BaseNotice v-if="error && !CartDialog.active.value" role="alert" tone="danger">{{ error }}</BaseNotice>
      <BaseSegmentedControl v-if="cashAvailable" :model-value="cash" :options="methods" aria-label="Спосіб оплати"
        class="grid-cols-2" option-class="inline-flex min-h-11 items-center justify-center gap-1 rounded-lg px-1 py-2 text-xs font-medium transition min-[360px]:gap-2 min-[360px]:text-sm"
        @update:model-value="cash = $event === true" />
      <p v-if="cash" class="text-xs text-ui-secondary">Підтвердьте отримання повної суми та видачу товару. Фіскальний чек не створюється.</p>
      <BaseButton variant="primary" size="lg" block :loading="paying" :disabled="!canPay" @click="emit('pay')">
        {{ cash ? 'Готівку отримано, товар видано' : 'Перейти до оплати' }} <ArrowRightIcon class="h-5 w-5 shrink-0" aria-hidden="true" />
      </BaseButton>
    </BaseCard>
  </Transition>
  <CartContent dialog-label="Кошик" max-width-class="max-w-lg" compact>
    <template #head>
      <ModalHeading @close="CartDialog.dismiss()">
        <template #leading><ShoppingBagIcon class="h-5 w-5" aria-hidden="true" /></template>
        Кошик
      </ModalHeading>
    </template>
    <template #body>
      <div class="pos-cart-body space-y-2.5">
        <ul class="divide-y divide-ui" aria-label="Товари в кошику">
          <li v-for="{ offer, quantity, quoteLine } in quotedRows" :key="offer.id" class="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 py-2">
            <div class="flex min-w-0 items-center gap-1.5">
              <img v-if="offer.image_url && !failedImages.includes(offer.id)" :src="assetUrl(offer.image_url)" alt="" class="h-10 w-10 shrink-0 rounded-lg bg-ui-subtle object-contain" @error="failedImages.push(offer.id)">
              <PhotoIcon v-else class="h-10 w-10 shrink-0 text-ui-muted" aria-hidden="true" />
              <div class="min-w-0 break-words text-sm">
                <p class="font-medium">{{ offer.name }}</p>
                <p v-if="quoteLine" class="text-xs font-medium">Ціна продажу: {{ posMoney(quoteLine.unit_minor) }}</p>
              </div>
            </div>
            <div class="flex items-center">
              <BaseButton variant="neutral" class="!h-11 !w-11 !p-0" :aria-label="`Зменшити кількість: ${offer.name}`" :disabled="!editable || quantity <= 1" @click="changeQuantity($event, offer, quantity - 1)">
                <MinusIcon class="h-5 w-5" aria-hidden="true" />
              </BaseButton>
              <span class="min-w-6 text-center text-sm tabular-nums" :aria-label="`Кількість: ${offer.name}`">{{ quantity }}</span>
              <BaseButton variant="neutral" class="!h-11 !w-11 !p-0" :aria-label="`Збільшити кількість: ${offer.name}`" :disabled="!editable || quantity >= Math.min(offer.available_quantity, maxQuantity)" @click="changeQuantity($event, offer, quantity + 1)">
                <PlusIcon class="h-5 w-5" aria-hidden="true" />
              </BaseButton>
            </div>
            <BaseButton variant="danger" size="lg" block class="col-span-2" :aria-label="`Видалити: ${offer.name}`" :disabled="!editable" @click="changeQuantity($event, offer, 0)">
              <TrashIcon class="h-5 w-5" aria-hidden="true" />Видалити
            </BaseButton>
          </li>
        </ul>
        <BaseLoader v-if="busy" inline size="sm" label="Розраховуємо кошик…" />
        <BaseCard v-if="quote" variant="subtle" padding="none" class="!rounded-xl p-2.5">
          <dl class="space-y-1 text-sm tabular-nums">
            <template v-if="quote.discount_minor > 0">
              <div class="flex justify-between gap-2"><dt class="text-ui-secondary">Сума товарів</dt><dd>{{ posMoney(quote.subtotal_minor) }}</dd></div>
              <div class="flex justify-between gap-2"><dt class="text-ui-secondary">Знижка</dt><dd>{{ posMoney(quote.discount_minor) }}</dd></div>
            </template>
            <div class="flex items-baseline justify-between gap-2 font-semibold" :class="{ 'border-t border-ui pt-2': quote.discount_minor > 0 }"><dt>До оплати</dt><dd class="text-lg">{{ posMoney(quote.amount_minor) }}</dd></div>
          </dl>
        </BaseCard>
        <BaseNotice v-if="error" role="alert" tone="danger">{{ error }}</BaseNotice>
        <BaseSegmentedControl v-if="cashAvailable" :model-value="cash" :options="methods" aria-label="Спосіб оплати"
          class="grid-cols-2" option-class="inline-flex min-h-11 items-center justify-center gap-1 rounded-lg px-1 py-2 text-xs font-medium transition min-[360px]:gap-2 min-[360px]:text-sm"
          @update:model-value="cash = $event === true" />
        <p v-if="cash" class="text-xs text-ui-secondary">Підтвердьте отримання повної суми та видачу товару. Фіскальний чек не створюється.</p>
        <footer class="backoffice-modal-actions">
          <BaseButton v-if="error && !quote" variant="neutral" size="lg" :disabled="busy || !editable" @click="emit('retry')"><ArrowPathIcon class="h-4 w-4 shrink-0" aria-hidden="true" />Повторити розрахунок</BaseButton>
          <BaseButton variant="primary" size="lg" block :loading="paying" :disabled="!canPay" @click="emit('pay')">
            {{ cash ? 'Готівку отримано, товар видано' : 'Перейти до оплати' }} <ArrowRightIcon class="h-5 w-5 shrink-0" aria-hidden="true" />
          </BaseButton>
        </footer>
      </div>
    </template>
  </CartContent>
</template>

<style scoped>
.pos-cart-bar {
  padding-bottom: calc(0.75rem + env(safe-area-inset-bottom, 0px));
}
.pos-cart-body { padding-bottom: env(safe-area-inset-bottom, 0px); }
@media (width < 1280px) {
  :global(body:has(.backoffice-bottom-nav) .pos-cart-bar) {
    bottom: calc(4rem + env(safe-area-inset-bottom, 0px));
    padding-bottom: 0.75rem;
  }
}
</style>
