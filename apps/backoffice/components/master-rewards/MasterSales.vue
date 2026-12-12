<script setup lang="ts">
import { useCommerceDialog } from '~/components/modals/commerce/useCommerceDialog'
import { BanknotesIcon, GiftIcon, ClockIcon, ShoppingBagIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import type { RewardEntry, RewardSummary } from '~/types/masterRewards'
import { rewardDate, rewardMoney, rewardPercent } from '~/utils/masterRewardsView'

const props = defineProps<{ entries: RewardEntry[], summary?: RewardSummary, loading: boolean }>()
const detail = ref<RewardEntry | null>(null)
const tiles = computed(() => [
  { label: 'Продажі', amount: props.summary?.sales_net_minor, icon: ShoppingBagIcon, color: 'sales' },
  { label: 'Нараховано', amount: props.summary?.accrued_minor, icon: GiftIcon, color: 'earned' },
  { label: 'Передано', amount: props.summary?.transferred_minor, icon: BanknotesIcon, color: 'paid' },
  { label: 'Очікується', amount: props.summary?.pending_minor, icon: ClockIcon, color: 'pending' },
])
const statusLabel = (entry: RewardEntry) => {
  if (entry.needs_review || entry.status === 'needs_review') return entry.status === 'transferred' ? 'Передано · на розгляді' : 'На розгляді'
  return entry.status === 'transferred' ? 'Передано' : 'Очікується'
}
const SaleDialog = useCommerceDialog('rewards.detail')
const SaleContent = SaleDialog.Content
</script>

<template>
  <dl v-if="summary" aria-label="Підсумки за період" class="sales-totals">
    <BaseCard v-for="tile in tiles" :key="tile.label" padding="sm" class="sales-tile" :class="tile.color">
      <span class="tile-icon"><component :is="tile.icon" class="h-5 w-5" aria-hidden="true" /></span>
      <div>
        <dt class="text-xs font-medium text-ui-secondary sm:text-sm">{{ tile.label }}</dt>
        <dd class="mt-1 text-lg font-semibold tabular-nums sm:text-xl">{{ rewardMoney(tile.amount ?? 0) }}</dd>
      </div>
    </BaseCard>
  </dl>
  <section aria-labelledby="sold-products" class="space-y-3">
    <h2 id="sold-products" class="text-lg font-semibold">Продані товари</h2>
    <p v-if="loading" role="status" class="text-sm text-ui-secondary">Завантаження…</p>
    <p v-else-if="!entries.length" class="text-sm text-ui-secondary">За цей період продажів немає.</p>
    <BaseTable v-else caption="Продані товари" dense min-width="0" table-class="sales-table table-fixed" wrapper-class="!rounded-2xl [&_.base-table__mobile-hint]:!hidden">
        <template #head>
          <tr><th scope="col" class="w-3/5 px-3 py-3 sm:w-1/2 sm:px-4">Товар</th><th scope="col" class="hidden px-3 py-3 sm:table-cell">Дата</th><th scope="col" class="hidden px-3 py-3 sm:table-cell">Кількість</th><th scope="col" class="px-3 py-3 text-right sm:px-4">Винагорода</th></tr>
        </template>
          <tr v-for="entry in entries" :key="entry.id" class="border-t border-ui">
            <td class="px-3 py-3 sm:px-4">
              <button type="button" class="group flex min-w-0 items-center gap-2.5 rounded-lg text-left sm:gap-3" @click="detail = entry">
                <img v-if="entry.product_image_url" :src="entry.product_image_url" alt="" class="product-thumb">
                <ShoppingBagIcon v-else class="product-thumb bg-ui-subtle p-2 text-ui-secondary" aria-hidden="true" />
                <span class="min-w-0"><span class="block break-words font-medium group-hover:underline">{{ entry.product_name }}</span><span class="mt-0.5 block text-xs text-ui-secondary sm:hidden">{{ rewardDate(entry.sold_at) }} · {{ entry.quantity }} шт.</span></span>
              </button>
            </td>
            <td class="hidden px-3 sm:table-cell">{{ rewardDate(entry.sold_at) }}</td>
            <td class="hidden px-3 sm:table-cell">{{ entry.quantity }} шт.</td>
            <td class="px-3 py-3 text-right sm:px-4">
              <span class="block whitespace-nowrap font-semibold tabular-nums">{{ rewardMoney(entry.reward_minor) }}</span>
              <span class="mt-0.5 block text-xs text-ui-secondary">{{ statusLabel(entry) }}</span>
            </td>
          </tr>
    </BaseTable>
  </section>

  <SaleContent max-width-class="max-w-md !h-auto" :identity="detail?.id" dialog-label="Деталі продажу" @dismiss="detail = null">
    <template #head="{ close }">
      <div class="flex items-center justify-between gap-3">
        <h2 class="text-lg font-semibold">Деталі продажу</h2>
        <BaseButton variant="ghost" class="min-h-11 min-w-11" aria-label="Закрити" @click="close">
          <XMarkIcon class="h-5 w-5" aria-hidden="true" />
        </BaseButton>
      </div>
    </template>
    <template #body>
      <div v-if="detail" class="space-y-4">
        <div class="flex items-center gap-4">
          <img v-if="detail.product_image_url" :src="detail.product_image_url" alt="" class="h-24 w-24 shrink-0 rounded-xl bg-white object-contain p-1">
          <div><h3 class="font-semibold">{{ detail.product_name }}</h3><p v-if="detail.product_description" class="mt-1 text-sm text-ui-secondary">{{ detail.product_description }}</p></div>
        </div>
        <dl class="grid grid-cols-2 gap-3 rounded-xl bg-ui-subtle p-4 text-sm">
          <div><dt class="text-ui-secondary">Дата продажу</dt><dd>{{ rewardDate(detail.sold_at) }}</dd></div>
          <div><dt class="text-ui-secondary">Замовлення</dt><dd>#{{ detail.order_id }}</dd></div>
          <div><dt class="text-ui-secondary">Кількість</dt><dd>{{ detail.quantity }} шт.</dd></div>
          <div><dt class="text-ui-secondary">Сума продажу</dt><dd>{{ rewardMoney(detail.base_minor) }}</dd></div>
          <div><dt class="text-ui-secondary">Винагорода · {{ rewardPercent(detail.rate_bps) }}</dt><dd class="font-semibold">{{ rewardMoney(detail.reward_minor) }}</dd></div>
          <div><dt class="text-ui-secondary">Статус</dt><dd>{{ statusLabel(detail) }}</dd></div>
        </dl>
      </div>
    </template>
  </SaleContent>
</template>

<style scoped>
.sales-totals { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.75rem; }
.sales-tile { display: flex; flex-direction: column; justify-content: space-between; align-items: flex-start; gap: 1rem; aspect-ratio: 1; width: 100%; max-width: 11rem; }
.sales-tile {
  background-image: linear-gradient(155deg, var(--tile-tint), transparent 82%);
}
.sales { --tile-tint: color-mix(in srgb, var(--bo-text-primary) 8%, transparent); }
.earned { --tile-tint: var(--bo-info-surface); }
.paid { --tile-tint: var(--bo-success-surface); }
.pending { --tile-tint: var(--bo-warning-surface); }
.tile-icon { display: grid; place-items: center; width: 2.5rem; height: 2.5rem; border-radius: 0.75rem; background: var(--bo-control); color: var(--bo-text-secondary); }
.earned .tile-icon { background: var(--bo-info-surface); color: var(--bo-info-text); }
.paid .tile-icon { background: var(--bo-success-surface); color: var(--bo-success-text); }
.pending .tile-icon { background: var(--bo-warning-surface); color: var(--bo-warning-text); }
:deep(.sales-table :is(th, td):last-child) { text-align: right; }
:deep(.sales-table tbody td) { color: var(--bo-text-primary); }
.product-thumb { width: 2.5rem; height: 2.5rem; flex: none; border-radius: 0.5rem; object-fit: contain; }
img.product-thumb { background: white; padding: 0.125rem; }
@media (min-width: 640px) {
  .sales-totals { grid-template-columns: repeat(4, minmax(0, 11rem)); }
}
</style>
