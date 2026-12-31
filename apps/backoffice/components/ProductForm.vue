<script setup lang="ts">
import { recommendShopPrice } from '~/utils/shopPriceRecommendation'
import { canManageCatalog } from '~/utils/catalogAccess'
import { categoryPathLabels } from '~/utils/categoryPaths'
import { catalogAddressFromName } from '~/utils/catalogAddress'
import { ArrowPathIcon, CodeBracketIcon, CubeIcon, PhotoIcon, PlusIcon, TagIcon } from '@heroicons/vue/24/outline'
import type { Brand, Category, ProductPayload } from '~/composables/useBackofficeApi'

provide('compactFieldHints', true)
const formId = `product-form-${useId()}`
const compactControlClass = 'base-control min-h-10 w-full px-3 py-2 text-sm'

interface GalleryRow {
  url: string
  index: number
}

const catalogAuth = useAuthStore()
const catalogEditable = computed(() => canManageCatalog(catalogAuth.user))

const props = defineProps<{
  categories: Category[]
  brands: Brand[]
  initialValue?: ProductPayload
  editBarbershopPrice?: boolean
  submitLabel?: string
  loading?: boolean
}>()

const categoryLabels = computed(() => categoryPathLabels(props.categories))
const categoryOptions = computed(() => [
  { value: null, label: 'Без категорії' },
  ...props.categories.map(category => ({
    value: category.id,
    label: categoryLabels.value.get(category.id) || category.name,
  })),
])
const brandOptions = computed(() => [
  { value: null, label: 'Без бренду' },
  ...props.brands.map(brand => ({ value: brand.id, label: brand.name })),
])

const emit = defineEmits<{
  submit: [value: ProductPayload]
}>()

const form = reactive<ProductPayload>({
  name: props.initialValue?.name ?? '',
  name_en: props.initialValue?.name_en ?? null,
  product_type: props.initialValue?.product_type ?? null,
  product_type_en: props.initialValue?.product_type_en ?? null,
  slug: props.initialValue?.slug ?? '',
  description: props.initialValue?.description ?? null,
  description_en: props.initialValue?.description_en ?? null,
  ingredients: props.initialValue?.ingredients ?? null,
  ingredients_en: props.initialValue?.ingredients_en ?? null,
  short_description: props.initialValue?.short_description ?? null,
  short_description_en: props.initialValue?.short_description_en ?? null,
  usage: props.initialValue?.usage ?? null,
  usage_en: props.initialValue?.usage_en ?? null,
  seo_title: props.initialValue?.seo_title ?? null,
  seo_description: props.initialValue?.seo_description ?? null,
  is_indexable: props.initialValue?.is_indexable ?? true,
  price: props.initialValue?.price ?? 0,
  recommended_retail_price: props.initialValue?.recommended_retail_price ?? null,
  shop_price: props.initialValue?.shop_price ?? null,
  sku: props.initialValue?.sku ?? null,
  stock_quantity: props.initialValue?.stock_quantity ?? 0,
  is_active: props.initialValue?.is_active ?? true,
  image_url: props.initialValue?.image_url ?? null,
  external_url: props.initialValue?.external_url ?? null,
  availability_status: props.initialValue?.availability_status ?? null,
  attributes_json: props.initialValue?.attributes_json ?? null,
  attribute_value_ids: props.initialValue?.attribute_value_ids ?? [],
  variant_group_key: props.initialValue?.variant_group_key ?? null,
  volume_ml: props.initialValue?.volume_ml ?? null,
  brand_id: props.initialValue?.brand_id ?? null,
  category_id: props.initialValue?.category_id ?? null,
})

const barbershopPriceOverride = ref<number | string | null>(props.initialValue?.barbershop_price_override ?? null)
const initialBarbershopPrice = props.initialValue?.barbershop_price_override ?? null

const shopPriceRecommendation = computed(() => recommendShopPrice(form.shop_price))
const applyShopPriceRecommendation = () => {
  if (shopPriceRecommendation.value !== null) form.shop_price = shopPriceRecommendation.value
}

const attributesText = ref(
  form.attributes_json ? JSON.stringify(form.attributes_json, null, 2) : '',
)
const galleryUrls = ref<string[]>([])
const galleryRows = computed<GalleryRow[]>(() => galleryUrls.value.map((url, index) => ({ url, index })))
const parseError = ref('')
const toast = useBaseToastNotification()
const autoAddress = ref(!props.initialValue)
const ask = useConfirm()
const addressChanged = computed(() => Boolean(props.initialValue && props.initialValue.slug !== form.slug.trim()))

watch(() => form.name, name => {
  if (autoAddress.value) form.slug = catalogAddressFromName(name)
})

const generateAddress = () => {
  autoAddress.value = !props.initialValue
  form.slug = catalogAddressFromName(form.name)
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const normalizedGalleryUrls = () =>
  galleryUrls.value.map(url => url.trim()).filter(Boolean)

const parseAttributeText = () => {
  const trimmed = attributesText.value.trim()
  if (!trimmed) return {}

  const parsed = JSON.parse(trimmed) as unknown
  if (!isRecord(parsed)) {
    throw new Error('Атрибути JSON мають бути обʼєктом.')
  }
  return parsed
}

const mergeStructuredAttributes = (attributes: Record<string, unknown>) => {
  const next = { ...attributes }
  const imageUrls = normalizedGalleryUrls()

  if (imageUrls.length) next.image_urls = imageUrls
  else delete next.image_urls

  return next
}

const syncAttributesTextFromStructured = () => {
  try {
    const attributes = parseAttributeText()
    const merged = mergeStructuredAttributes(attributes)
    attributesText.value = Object.keys(merged).length ? JSON.stringify(merged, null, 2) : ''
    parseError.value = ''
  }
  catch (error: unknown) {
    parseError.value = error instanceof Error ? error.message : 'Атрибути JSON мають бути валідним JSON.'
  }
}

const syncStructuredFromAttributes = (attributes: Record<string, unknown> | null) => {
  const normalizedAttributes = attributes || {}
  galleryUrls.value = Array.isArray(normalizedAttributes.image_urls)
    ? normalizedAttributes.image_urls.filter((image): image is string => typeof image === 'string')
    : []
}

const syncStructuredFromAttributesText = () => {
  try {
    const attributes = parseAttributeText()
    syncStructuredFromAttributes(attributes)
    parseError.value = ''
  }
  catch (error: unknown) {
    parseError.value = error instanceof Error ? error.message : 'Атрибути JSON мають бути валідним JSON.'
  }
}

const addGalleryUrl = () => {
  galleryUrls.value.push('')
}

const removeGalleryUrl = (index: number) => {
  galleryUrls.value.splice(index, 1)
}

const updateGalleryUrl = (index: number, value: string) => {
  galleryUrls.value[index] = value
}

const galleryPreviewUrls = computed(() => {
  const images = new Set<string>()
  if (form.image_url?.trim()) images.add(form.image_url.trim())
  for (const image of normalizedGalleryUrls()) images.add(image)
  return [...images]
})

syncStructuredFromAttributes(form.attributes_json)

watch(galleryUrls, syncAttributesTextFromStructured, { deep: true })

watch(
  () => props.initialValue,
  value => {
    if (!value) return
    Object.assign(form, value)
    attributesText.value = value.attributes_json ? JSON.stringify(value.attributes_json, null, 2) : ''
    syncStructuredFromAttributes(value.attributes_json)
  },
  { deep: true },
)

const normalizeText = (value: string) => {
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

const submit = () => {
  if (!catalogEditable.value) return
  parseError.value = ''
  let attributesJson: Record<string, unknown> | null = null

  try {
    const mergedAttributes = mergeStructuredAttributes(parseAttributeText())
    attributesJson = Object.keys(mergedAttributes).length ? mergedAttributes : null
  }
  catch (error: unknown) {
    parseError.value = error instanceof Error ? error.message : 'Атрибути JSON мають бути валідним JSON.'
    toast.warning(parseError.value)
    return
  }

  const manualPrice = barbershopPriceOverride.value == null || barbershopPriceOverride.value === '' ? null : Number(barbershopPriceOverride.value)
  const { attribute_value_ids: selectedAttributeIds = [], ...productFields } = form
  const initialAttributeIds = props.initialValue?.attribute_value_ids ?? []
  const attributesChanged = selectedAttributeIds.length !== initialAttributeIds.length
    || selectedAttributeIds.some(id => !initialAttributeIds.includes(id))
  emit('submit', {
    ...productFields,
    ...(attributesChanged ? { attribute_value_ids: selectedAttributeIds } : {}),
    ...(props.editBarbershopPrice && manualPrice !== initialBarbershopPrice
      ? { barbershop_price_override: manualPrice }
      : {}),
    slug: form.slug.trim(),
    name: form.name.trim(),
    name_en: normalizeText(form.name_en ?? ''),
    product_type: normalizeText(form.product_type ?? ''),
    product_type_en: normalizeText(form.product_type_en ?? ''),
    description: normalizeText(form.description ?? ''),
    description_en: normalizeText(form.description_en ?? ''),
    ingredients: normalizeText(form.ingredients ?? ''),
    ingredients_en: normalizeText(form.ingredients_en ?? ''),
    short_description: normalizeText(form.short_description ?? ''),
    short_description_en: normalizeText(form.short_description_en ?? ''),
    usage: normalizeText(form.usage ?? ''),
    usage_en: normalizeText(form.usage_en ?? ''),
    seo_title: normalizeText(form.seo_title ?? ''),
    seo_description: normalizeText(form.seo_description ?? ''),
    sku: normalizeText(form.sku ?? ''),
    image_url: normalizeText(form.image_url ?? ''),
    external_url: normalizeText(form.external_url ?? ''),
    availability_status: normalizeText(form.availability_status ?? ''),
    price: Number(form.price),
    shop_price: form.shop_price == null || String(form.shop_price).trim() === '' ? null : Number(form.shop_price),
    recommended_retail_price: form.recommended_retail_price === null ? null : Number(form.recommended_retail_price),
    stock_quantity: Number(form.stock_quantity),
    attributes_json: attributesJson,
    variant_group_key: normalizeText(form.variant_group_key ?? ''),
    volume_ml: form.volume_ml ? Number(form.volume_ml) : null,
    brand_id: form.brand_id || null,
    category_id: form.category_id || null,
  })
}

const requestSubmit = async () => {
  if (addressChanged.value && !await ask({
    title: 'Змінити адресу товару?',
    message: 'Адресу товару буде змінено. Перевірити перенаправлення зі старої адреси можна в розділі «Перенаправлення».',
    confirmLabel: 'Змінити адресу',
  })) return
  submit()
}

const englishSeoStatus = computed(() => {
  if (!form.is_active || !form.is_indexable) return 'Індексацію вимкнено для цього товару'
  const hasText = (value?: string | null) => Boolean(value?.replace(/<[^>]*>|&nbsp;|&#160;/gi, ' ').trim())
  const missing = []
  if (!form.name_en?.trim()) missing.push('назву')
  if (hasText(form.short_description) && !hasText(form.short_description_en)) missing.push('короткий опис')
  if (hasText(form.description) && !hasText(form.description_en)) missing.push('опис')
  return missing.length ? `Для індексації англійською додайте ${missing.join(', ')}` : 'Переклад для індексації заповнено'
})
</script>

<template>
  <form v-if="catalogEditable" class="space-y-3 [&_.base-field__label]:min-h-8" @submit.prevent="requestSubmit">
    <div class="grid min-w-0 grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
      <BaseCard as="section" padding="sm" class="min-w-0 space-y-3">
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h2 class="flex items-center gap-2 text-base font-semibold text-ui-primary"><CubeIcon class="h-4 w-4 text-ui-muted" aria-hidden="true" />Основна інформація</h2>
          <BaseButton
            type="button"
            variant="secondary" size="sm" class="gap-1.5 sm:self-auto"
            @click="generateAddress"
          >
            <ArrowPathIcon class="h-3.5 w-3.5" aria-hidden="true" />
            Створити адресу з назви
          </BaseButton>
        </div>
        <div class="grid gap-3 sm:grid-cols-2">
          <BaseInput label="Назва" :input-class="compactControlClass" v-model="form.name" required />
          <BaseInput label="Адреса товару" :input-class="compactControlClass" hint="Частина посилання після /products/. Якщо адреса зайнята, додайте бренд, об’єм або артикул." v-model="form.slug" maxlength="255" required @update:model-value="autoAddress = false" />
          <BaseInput label="SKU" :input-class="compactControlClass" v-model="form.sku" />
          <BaseInput label="Тип товару" :input-class="compactControlClass" v-model="form.product_type" maxlength="255" />
          <BaseInput label="Ціна" :input-class="compactControlClass" hint="Базова ціна товару. Ціну сайту можна задати окремо." v-model.number="form.price" type="number" min="0.01" step="0.01" required />
          <div class="min-w-0 space-y-2">
            <BaseInput :id="`${formId}-shop-price`" :aria-describedby="`${formId}-shop-price-policy ${formId}-shop-price-recommendation`" label="Наша ціна в магазині" :input-class="compactControlClass" hint="Ціна для сайту та замовлень. Акції застосовуються до неї." v-model.number="form.shop_price" type="number" min="0.01" step="0.01" />
            <p :id="`${formId}-shop-price-policy`" class="text-xs text-ui-muted">
              Підказка: найближча нижча ціла ціна із закінченням на 9, якщо зниження не перевищує 2%. Наприклад, 500 → 499 грн. Ви можете залишити будь-яку ціну; зміна застосовується лише кнопкою.
            </p>
            <div :id="`${formId}-shop-price-recommendation`" role="status" aria-live="polite" aria-atomic="true" class="text-xs text-ui-muted">
              <template v-if="shopPriceRecommendation !== null">
                <p>Рекомендація: {{ shopPriceRecommendation }} грн.</p>
                <BaseButton type="button" variant="secondary" size="sm" class="mt-1" :disabled="loading || !catalogEditable" @click="applyShopPriceRecommendation">
                  Застосувати {{ shopPriceRecommendation }} грн
                </BaseButton>
              </template>
            </div>
          </div>
          <BaseInput v-if="editBarbershopPrice" label="Ціна барбершопу" :input-class="compactControlClass" hint="Залиште поле порожнім, щоб ціна на касі розраховувалася автоматично." v-model.number="barbershopPriceOverride" type="number" min="0.01" max="99999999.99" step="0.01" />
          <BaseInput label="Рекомендована роздрібна ціна" :input-class="compactControlClass" v-model.number="form.recommended_retail_price" type="number" min="0" step="0.01" />
          <BaseInput label="Кількість на складі" :input-class="compactControlClass" hint="Поточний залишок товару." v-model.number="form.stock_quantity" type="number" min="0" />
          <BaseField label="Публікація" hint="Неактивний товар прихований від покупців." as="div" root-class="space-y-1.5 text-sm">
            <BaseToggle v-model="form.is_active" label="Товар активний" />
          </BaseField>
        </div>
        <BaseTextarea label="Короткий опис" :textarea-class="compactControlClass" v-model="form.short_description" rows="2" />
        <BaseTextarea label="Опис" :textarea-class="compactControlClass" v-model="form.description" rows="4" />
        <BaseTextarea label="Склад" :textarea-class="compactControlClass" v-model="form.ingredients" rows="3" />
        <BaseTextarea label="Спосіб застосування" :textarea-class="compactControlClass" v-model="form.usage" rows="3" />
        <details class="rounded-xl border border-ui px-3 py-2.5">
          <summary class="cursor-pointer text-sm font-medium text-ui-primary">Англійська версія
            <span class="block text-xs font-normal text-ui-muted">{{ englishSeoStatus }}</span>
          </summary>
          <div class="mt-3 space-y-3">
            <BaseInput label="Назва англійською" :input-class="compactControlClass" v-model="form.name_en" minlength="2" maxlength="255" />
            <BaseInput label="Тип товару англійською" :input-class="compactControlClass" v-model="form.product_type_en" maxlength="255" />
            <BaseTextarea label="Короткий опис англійською" :textarea-class="compactControlClass" v-model="form.short_description_en" rows="2" />
            <BaseTextarea label="Опис англійською" :textarea-class="compactControlClass" v-model="form.description_en" rows="4" />
            <BaseTextarea label="Склад англійською" :textarea-class="compactControlClass" v-model="form.ingredients_en" rows="3" />
            <BaseTextarea label="Спосіб застосування англійською" :textarea-class="compactControlClass" v-model="form.usage_en" rows="3" />
          </div>
        </details>
        <details class="rounded-xl border border-ui px-3 py-2.5">
          <summary class="cursor-pointer text-sm font-medium text-ui-primary">Вигляд у пошуку</summary>
          <SearchAppearanceFields v-model:title="form.seo_title" v-model:description="form.seo_description" v-model:discoverable="form.is_indexable" :page-name="form.name" class="mt-3" />
        </details>
      </BaseCard>

      <BaseCard as="section" padding="sm" class="min-w-0 space-y-3">
        <h2 class="flex items-center gap-2 text-base font-semibold text-ui-primary"><TagIcon class="h-4 w-4 text-ui-muted" aria-hidden="true" />Зв’язки та медіа</h2>
        <BaseSelect
          :id="`${formId}-category`"
          :model-value="form.category_id"
          :options="categoryOptions"
          :searchable="categories.length > 10"
          label="Категорія"
          hint="Категорія визначає розділ товару в каталозі."
          @update:model-value="form.category_id = typeof $event === 'number' ? $event : null"
        >
          <template #option="{ option }">
            <span class="min-w-0 font-medium [overflow-wrap:anywhere]">{{ option.label }}</span>
          </template>
        </BaseSelect>
        <BaseSelect
          :id="`${formId}-brand`"
          :model-value="form.brand_id"
          :options="brandOptions"
          :searchable="brands.length > 10"
          label="Бренд"
          hint="Виробник товару для пошуку та фільтрації каталогу."
          @update:model-value="form.brand_id = typeof $event === 'number' ? $event : null"
        >
          <template #option="{ option }">
            <span class="min-w-0 font-medium [overflow-wrap:anywhere]">{{ option.label }}</span>
          </template>
        </BaseSelect>
        <ProductCatalogAttributes
          :model-value="form.attribute_value_ids ?? []"
          @update:model-value="form.attribute_value_ids = $event"
        />
        <div class="grid gap-3 sm:grid-cols-2">
          <BaseInput label="Об’єм, мл" :input-class="compactControlClass" v-model.number="form.volume_ml" type="number" min="1" step="1" />
          <BaseInput label="Група об’ємів" :input-class="compactControlClass" hint="Задайте однаковий код для різних об’ємів того самого товару." v-model="form.variant_group_key" maxlength="64" />
        </div>
        <details class="rounded-xl border border-ui px-3 py-2.5">
          <summary class="cursor-pointer text-sm font-medium text-ui-primary"><PhotoIcon class="mr-1 inline h-4 w-4 text-ui-muted" aria-hidden="true" />Зовнішні URL / старі зображення</summary>
          <div class="mt-3 space-y-3">
            <BaseInput label="URL зображення" :input-class="compactControlClass" hint="Старе зовнішнє посилання. Завантажені фото керуються в галереї товару." v-model="form.image_url" />
            <BaseInput label="Доступність у постачальника" :input-class="compactControlClass" hint="Показана на сайті наявність залежить від складу й дозволу на передзамовлення." v-model="form.availability_status" maxlength="32" />
            <div class="space-y-3">
              <div class="flex items-center justify-between gap-3">
                <h3 class="text-sm font-semibold text-ui-primary">Галерея</h3>
                <BaseButton variant="ghost"
                  type="button"
                  class="inline-flex min-h-9 items-center justify-center gap-2 rounded-full border border-ui px-3 py-2 text-xs font-medium text-ui-secondary transition hover:bg-ui-hover"
                  @click="addGalleryUrl"
                >
                  <PlusIcon class="h-4 w-4" aria-hidden="true" />
                  Додати
                </BaseButton>
              </div>
              <div v-if="galleryUrls.length" class="space-y-3">
                <ProductGalleryUrlField
                  v-for="row in galleryRows"
                  :key="row.index"
                  :model-value="row.url"
                  :position="row.index + 1"
                  :input-class="compactControlClass"
                  @update:model-value="updateGalleryUrl(row.index, $event)"
                  @remove="removeGalleryUrl(row.index)"
                />
              </div>
              <p v-else class="rounded-lg bg-ui-subtle px-3 py-2 text-xs text-ui-muted">
                Додаткові зображення не задані.
              </p>
              <div v-if="galleryPreviewUrls.length" class="grid grid-cols-3 gap-2">
                <a
                  v-for="image in galleryPreviewUrls"
                  :key="image"
                  :href="image"
                  target="_blank"
                  rel="noreferrer"
                  class="group overflow-hidden rounded-2xl border border-ui bg-ui-elevated"
                >
                  <img :src="image" alt="" class="h-20 w-full object-cover transition group-hover:scale-[1.02]">
                </a>
              </div>
            </div>
          </div>
        </details>
        <BaseInput label="Зовнішній URL" :input-class="compactControlClass" hint="Посилання на товар у зовнішньому джерелі." v-model="form.external_url" />
        <details :open="Boolean(parseError)" class="rounded-xl border border-ui px-3 py-2.5">
          <summary class="cursor-pointer text-sm font-medium text-ui-primary"><CodeBracketIcon class="mr-1 inline h-4 w-4 text-ui-muted" aria-hidden="true" />Додаткові атрибути JSON</summary>
          <BaseTextarea
            v-model="attributesText"
            label="Атрибути JSON"
            hint="Історичні атрибути та дані постачальника у форматі JSON. Галерея синхронізується з полем вище."
            :error="parseError"
            rows="6"
            field-class="mt-3 space-y-1.5 text-sm"
            textarea-class="base-control w-full px-3 py-2 font-mono text-xs"
           @blur="syncStructuredFromAttributesText"
            @change="syncStructuredFromAttributesText"
         />
        </details>
      </BaseCard>
    </div>

    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
      <BaseButton type="submit" :disabled="loading" variant="primary" size="sm" :loading="loading">
        {{ submitLabel || 'Зберегти товар' }}
      </BaseButton>
    </div>
  </form>
</template>
