<script setup lang="ts">
import { ExclamationTriangleIcon } from '@heroicons/vue/24/outline'
import type { OrderItemResponse } from '~/composables/useBackofficeApi'
import type { RewardEntryView } from '~/types/masterRewardsView'
import { rewardDate, rewardMoney, rewardPercent } from '~/utils/masterRewardsView'
const props = defineProps<{ entries: RewardEntryView[], loading?: boolean, selected?: number[], admin?: boolean, disabled?: boolean, selectionMasterId?: number }>()
const emit = defineEmits<{ toggle: [id: number], review: [entry: RewardEntryView] }>()
const stateLabel = (entry: RewardEntryView) => entry.state === 'transferred' ? (entry.needsReview ? 'Передано · потребує рішення' : 'Передано') : entry.needsReview ? 'Потребує рішення' : 'Очікується'
const reviewLabel = (entry: RewardEntryView) => entry.needsReview ? 'Розглянути позначку' : 'Позначити спір / повернення'

const { getOrder } = useBackofficeApi()
const order = shallowRef<{ id: number, items: OrderItemResponse[], initialItemId: number }>()
const pendingId = ref<number>()
const orderError = ref('')
let request = 0
watch(() => props.loading, () => {
  request++
  pendingId.value = undefined
  order.value = undefined
  orderError.value = ''
})

async function openProduct(entry: RewardEntryView) {
  if (!props.admin || props.disabled || pendingId.value != null) return
  const token = ++request
  pendingId.value = entry.id
  orderError.value = ''
  try {
    const { id, items } = await getOrder(entry.orderId)
    if (token !== request) return
    if (id !== entry.orderId || !items.some(item => item.id === entry.orderItemId)) {
      orderError.value = 'Позицію не знайдено в замовленні.'
      return
    }
    order.value = { id, items, initialItemId: entry.orderItemId }
  } catch {
    if (token === request) orderError.value = 'Не вдалося завантажити замовлення. Натисніть на товар ще раз.'
  } finally {
    if (token === request) pendingId.value = undefined
  }
}
</script>

<template>
  <BaseNotice v-if="orderError" tone="danger" role="alert">{{ orderError }}</BaseNotice>
  <BaseTable
    caption="Нарахування за товари"
    min-width="58rem"
    dense
    :loading="loading"
    loading-label="Завантаження нарахувань…"
    :empty="!entries.length"
    empty-title="Нарахувань за цей період немає."
  >
    <template #head>
      <tr>
        <th v-if="admin" scope="col" class="w-12"><span class="sr-only">Обрати</span></th>
        <th scope="col">Товар</th>
        <th scope="col" class="!text-right">Винагорода</th>
        <th scope="col">Майстер</th>
        <th scope="col" class="!text-right">База × ставка</th>
        <th scope="col">Статус</th>
        <th v-if="admin" scope="col" class="w-16 !text-center">Дії</th>
      </tr>
    </template>
    <tr v-for="entry in entries" :key="entry.id" :class="{ 'is-selected': selected?.includes(entry.id) }">
      <td v-if="admin">
        <BaseCheckbox
          :aria-label="`Обрати нарахування #${entry.id}: ${entry.product}`"
          :checked="selected?.includes(entry.id)"
          :disabled="disabled || !entry.canSettle || (selectionMasterId != null && entry.masterId !== selectionMasterId)"
          @change="emit('toggle', entry.id)"
        />
      </td>
      <td class="min-w-[12rem]">
        <BaseButton
          v-if="admin" variant="ghost" size="sm" aria-haspopup="dialog"
          class="max-w-full text-left hover:underline" :disabled="disabled || pendingId != null"
          :loading="pendingId === entry.id" loading-label="Завантаження товарів…" @click="openProduct(entry)"
        >
          <span class="whitespace-normal text-ui-accent [overflow-wrap:anywhere]">{{ entry.product }}</span>
        </BaseButton>
        <span v-else>{{ entry.product }}</span>
        <span class="block text-xs text-ui-secondary">{{ rewardDate(entry.soldAt) }} · #{{ entry.orderId }} · {{ entry.quantity }} шт.</span>
      </td>
      <td class="whitespace-nowrap !text-right font-semibold tabular-nums">{{ rewardMoney(entry.rewardMinor) }}</td>
      <td class="min-w-[11rem]"><MasterProfileAvatar show-name :master-id="entry.masterId" :master="entry.profile" :name="entry.master" /></td>
      <td class="whitespace-nowrap !text-right tabular-nums">
        {{ rewardMoney(entry.basisMinor) }}
        <span class="block text-xs text-ui-secondary">× {{ rewardPercent(entry.rateBps) }}</span>
      </td>
      <td>
        <BaseBadge dot :tone="entry.needsReview ? 'warning' : entry.state === 'transferred' ? 'success' : 'info'">
          {{ stateLabel(entry) }}
        </BaseBadge>
        <p v-if="entry.reason" class="text-xs text-ui-secondary">{{ entry.reason }}</p>
      </td>
      <td v-if="admin" class="!text-center">
        <BaseButton
          variant="ghost" icon-only size="lg" :icon="ExclamationTriangleIcon"
          :aria-label="`${reviewLabel(entry)} · #${entry.id} · ${entry.product}`"
          :title="reviewLabel(entry)" :disabled="disabled"
          @click="emit('review', entry)"
        />
      </td>
    </tr>
  </BaseTable>

  <PosProductDetails v-if="admin" :order="order" @close="order = undefined" />
</template>
