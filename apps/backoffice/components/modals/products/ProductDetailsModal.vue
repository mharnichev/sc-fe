<script setup lang="ts">
import { CubeIcon } from '@heroicons/vue/24/outline'
import { canManageCatalog } from '~/utils/catalogAccess'
import { productDisplayImages } from '~/utils/productImages'
import type { ModalEvents, ProductDetailsInput } from '../../../utils/modal-registry'
import type { InventoryProduct } from '~/types/inventory'
import { beforeFeeReview, salesChannels, salesColumns, salesMoney } from '~/utils/productSales'

const props = defineProps<ProductDetailsInput & { modelValue: boolean }>()
const emit = defineEmits<ModalEvents<'product.details'>>()
const { getInventoryProduct } = useBackofficeApi()
const assetUrl = useAssetUrl()
const auth = useAuthStore()
const { isAdmin } = useBackofficeAccess()
const { formatMoney } = useBookingFormatting()
const editable = computed(() => canManageCatalog(auth.user))
const expanded = ref(props.photoIndex != null)
const body = ref<HTMLElement>()
watch(expanded, () => {
  body.value?.querySelector<HTMLButtonElement>('[data-photo-toggle]')?.focus({ preventScroll: true })
}, { flush: 'post' })
const selected = ref(props.photoIndex ?? 0)
const details = shallowRef<InventoryProduct>()
const current = computed(() => details.value || props.product)
const pending = ref(true)
const failedImage = ref(false)
const photos = computed(() => {
  const urls = productDisplayImages(current.value)
  return urls.length || !props.image ? urls : [props.image]
})
const activeIndex = computed(() => selected.value < photos.value.length ? selected.value : 0)
const photo = computed(() => assetUrl(photos.value[activeIndex.value]))
watch(photo, () => { failedImage.value = false })
onMounted(async () => {
  try {
    if (!editable.value || props.product) return
    const data = await getInventoryProduct(props.productId)
    if (data.id === props.productId) details.value = data
  } catch {
    // Sales remain available without catalog permissions.
  } finally {
    pending.value = false
  }
})
</script>

<template>
  <BaseModal :model-value="modelValue" :aria-label="expanded ? 'Фото: ' + name : name" :max-width-class="expanded ? 'max-w-4xl' : 'max-w-lg !h-auto'"
    @update:model-value="emit('update:modelValue', $event)" @after-leave="emit('after-leave')">
    <template #head="{ close }">
      <ModalHeading :subtitle="sale ? salesChannels[sale.channel] + ' · ' + period : 'Товар №' + productId" @close="close">
        {{ current?.name || name }}
      </ModalHeading>
    </template>
    <template #body>
      <div ref="body">
        <div v-if="expanded && photos.length" class="space-y-3 text-center">
          <img :src="photo" :alt="`${name} — фото ${activeIndex + 1}`" class="h-[50dvh] w-full rounded-xl bg-ui-surface object-contain" />
          <p role="status" class="text-sm text-ui-secondary">{{ activeIndex + 1 }} / {{ photos.length }}</p>
          <div v-if="photos.length > 1" class="flex flex-wrap justify-center gap-2">
            <BaseButton v-for="(url, index) in photos" :key="url" :variant="activeIndex === index ? 'primary' : 'ghost'" size="sm" :aria-label="`Фото ${index + 1}`"
              :aria-pressed="activeIndex === index" @click="selected = index">
              <img :src="assetUrl(url)" alt="" class="size-16 rounded-lg bg-ui-surface object-contain" loading="lazy" />
            </BaseButton>
          </div>
          <BaseButton data-photo-toggle variant="outline" @click="expanded = false">До картки товару</BaseButton>
        </div>
        <div v-else class="space-y-4 text-sm">
          <div class="flex items-center gap-3 rounded-lg bg-ui-subtle p-3">
            <BaseButton v-if="photo && !failedImage" data-photo-toggle variant="ghost" size="sm" class="w-24 shrink-0 flex-col sm:w-32"
              :aria-label="'Переглянути всі фото: ' + name" @click="expanded = true">
              <img :src="photo" alt="" class="aspect-square w-full rounded-lg bg-ui-surface object-contain p-1" @error="failedImage = true" />
              <span v-if="photos.length" class="mt-1 block text-xs text-ui-accent">Фото · {{ photos.length }}</span>
            </BaseButton>
            <CubeIcon v-else class="size-10 shrink-0 text-ui-secondary" />
            <div v-if="current" class="min-w-0 space-y-1 [overflow-wrap:anywhere]">
              <p v-if="current.brand_name" class="font-semibold">{{ current.brand_name }}</p>
              <p v-if="current.package_size || current.volume_ml">{{ current.package_size || current.volume_ml + ' мл' }}</p>
              <p v-if="current.sku" class="text-ui-secondary">Артикул {{ current.sku }}</p>
              <p v-if="current.barbershop_price != null">Барбершоп <b>{{ formatMoney(current.barbershop_price) }}</b></p>
              <p v-if="editable && isAdmin && current.effective_shop_price != null">Сайт <b>{{ formatMoney(current.effective_shop_price) }}</b></p>
              <p v-if="current.on_hand != null">На складі <b>{{ current.on_hand }} шт.</b></p>
              <p v-if="current.reserved != null">У резерві <b>{{ current.reserved }} шт.</b></p>
              <p v-if="current.available != null">Доступно <b>{{ current.available }} шт.</b></p>
            </div>
            <p v-else-if="pending" role="status">Завантажуємо дані товару…</p>
            <p v-else>Дані каталогу недоступні</p>
          </div>
          <NuxtLink v-if="editable" :to="`/products/${productId}`" class="block font-medium text-ui-accent hover:underline">Відкрити в каталозі →</NuxtLink>
          <dl v-if="sale" class="space-y-2">
            <div v-for="[key, label] in salesColumns" :key="key" class="flex items-center justify-between gap-2">
              <dt class="text-ui-secondary">{{ label }}</dt>
              <dd class="text-right font-semibold tabular-nums">
                <StatisticsSaleRewards v-if="key === 'rewards_minor'" :sale="sale" />
                <template v-else-if="key === 'after_bank_minor' && sale.after_bank_minor == null && beforeFeeReview(sale) != null">
                  {{ salesMoney(beforeFeeReview(sale)) }}
                  <span class="block text-xs text-ui-secondary">До звірки</span>
                </template>
                <template v-else>{{ key === 'units' ? sale.units ?? '—' : salesMoney(sale[key]) }}</template>
              </dd>
            </div>
          </dl>
          <ul v-if="sale?.issues.length" class="ui-status-warning list-disc rounded-lg py-3 pl-7 pr-3">
            <li v-for="issue in sale.issues" :key="issue">{{ issue }}</li>
          </ul>
        </div>
      </div>
    </template>
  </BaseModal>
</template>
