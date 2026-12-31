<script setup lang="ts">
import { ArrowLeftIcon } from '@heroicons/vue/24/outline'
import type { BaseSelectOption, BaseSelectValue } from '~/components/BaseSelect.vue'
import type {
  ShopEditorialBrandOption,
  ShopEditorialCategoryOption,
  ShopEditorialFilters,
  ShopEditorialOptionPage,
  ShopEditorialPage,
  ShopEditorialPayload,
} from '~/types/shopEditorial'
import { shopEditorialSlugFromTitle, shopEditorialLifecycleLabel } from '~/utils/shopEditorial'

const props = defineProps<{ pageId?: number }>()
const isNew = computed(() => !props.pageId)
const api = useApi()
const catalogApi = useBackofficeApi()
const toast = useBaseToastNotification()
const { apiErrorMessage } = useBookingFormatting()
const router = useRouter()
const route = useRoute()
const returnTo = computed(() => {
  const raw = Array.isArray(route.query.return_to) ? route.query.return_to[0] : route.query.return_to
  return raw?.startsWith('/shop-editorial') && !raw.startsWith('//') ? raw : '/shop-editorial'
})
const slugManuallyEdited = ref(Boolean(props.pageId))

const blankFilters = (): ShopEditorialFilters => ({
  brand_slug: null,
  category_slug: null,
  attribute_value_ids: [],
  price_min: null,
  price_max: null,
  is_top: null,
  in_stock: null,
  sort: 'newest',
})

const blankPayload = (): ShopEditorialPayload => ({
  page_kind: 'campaign',
  slug: null,
  title_uk: '',
  title_en: null,
  intro_uk: '',
  intro_en: null,
  content_uk: '',
  content_en: null,
  seo_title_uk: null,
  seo_title_en: null,
  seo_description_uk: null,
  seo_description_en: null,
  filters: blankFilters(),
  publication_status: 'draft',
  is_indexable: true,
  publish_on: null,
  starts_on: null,
  ends_on: null,
  keep_after_end: false,
})

const loadReferences = async () => {
  const [brandFirst, categoryFirst, attributes] = await Promise.all([
    api<ShopEditorialOptionPage<ShopEditorialBrandOption>>('/backoffice/brands', { query: { page: 1, page_size: 100 } }),
    api<ShopEditorialOptionPage<ShopEditorialCategoryOption>>('/backoffice/categories', { query: { page: 1, page_size: 100 } }),
    catalogApi.getCatalogAttributes(),
  ])
  const brandPages: ShopEditorialOptionPage<ShopEditorialBrandOption>[] = [brandFirst]
  const categoryPages: ShopEditorialOptionPage<ShopEditorialCategoryOption>[] = [categoryFirst]
  const requests: Promise<void>[] = []
  for (let page = 2; page <= Math.ceil(brandFirst.total / brandFirst.page_size); page++) {
    requests.push(api<ShopEditorialOptionPage<ShopEditorialBrandOption>>('/backoffice/brands', { query: { page, page_size: brandFirst.page_size } })
      .then(result => { brandPages.push(result) }))
  }
  for (let page = 2; page <= Math.ceil(categoryFirst.total / categoryFirst.page_size); page++) {
    requests.push(api<ShopEditorialOptionPage<ShopEditorialCategoryOption>>('/backoffice/categories', { query: { page, page_size: categoryFirst.page_size } })
      .then(result => { categoryPages.push(result) }))
  }
  await Promise.all(requests)
  return {
    brands: brandPages.flatMap(page => page.items),
    categories: categoryPages.flatMap(page => page.items),
    attributes,
  }
}

const [pageState, referencesState] = await Promise.all([
  useAsyncData(`backoffice-shop-editorial-page-${props.pageId || 'new'}`, () => props.pageId
    ? api<ShopEditorialPage>(`/backoffice/shop-editorial/pages/${props.pageId}`)
    : Promise.resolve(null)),
  useAsyncData('backoffice-shop-editorial-reference-options', loadReferences),
])
const { data: record, pending: loadingPage, error: pageError, refresh } = pageState
const { data: references, pending: loadingReferences, error: referencesError, refresh: refreshReferences } = referencesState

const form = reactive<ShopEditorialPayload>(blankPayload())
const savedForm = ref('')
const saving = ref(false)
const slugSyncing = ref(false)
const dirty = computed(() => savedForm.value !== JSON.stringify(form))
const errorText = computed(() => pageError.value || referencesError.value
  ? apiErrorMessage(pageError.value || referencesError.value, 'Не вдалося завантажити потрібні дані сторінки.')
  : '')

const cleanOptional = (value: string | null | undefined) => value?.trim() || null
const cleanPrice = (value: number | string | null | undefined) => {
  const normalized = value === null || value === undefined ? '' : String(value).trim()
  return normalized ? normalized : null
}

const syncForm = (page: ShopEditorialPage | null | undefined) => {
  Object.assign(form, page ? {
    page_kind: page.page_kind,
    slug: page.slug,
    title_uk: page.title_uk,
    title_en: page.title_en || '',
    intro_uk: page.intro_uk,
    intro_en: page.intro_en || '',
    content_uk: page.content_uk,
    content_en: page.content_en || '',
    seo_title_uk: page.seo_title_uk || '',
    seo_title_en: page.seo_title_en || '',
    seo_description_uk: page.seo_description_uk || '',
    seo_description_en: page.seo_description_en || '',
    filters: { ...blankFilters(), ...page.filters },
    publication_status: page.publication_status,
    is_indexable: page.is_indexable,
    publish_on: page.publish_on || '',
    starts_on: page.starts_on || '',
    ends_on: page.ends_on || '',
    keep_after_end: page.keep_after_end,
  } : blankPayload())
  slugManuallyEdited.value = Boolean(props.pageId)
  savedForm.value = JSON.stringify(form)
}
watch(record, syncForm, { immediate: true })

watch(() => form.title_uk, (value) => {
  if (!isNew.value || slugManuallyEdited.value) return
  slugSyncing.value = true
  form.slug = shopEditorialSlugFromTitle(value) || ''
  nextTick(() => { slugSyncing.value = false })
})

const brandOptions = computed<BaseSelectOption[]>(() => [
  { value: '', label: 'Без обмеження брендом' },
  ...(references.value?.brands || []).filter(brand => brand.is_active !== false).map(brand => ({
    value: brand.slug,
    label: `${brand.name} · ${brand.slug}`,
  })),
])
const categoryOptions = computed<BaseSelectOption[]>(() => [
  { value: '', label: 'Без обмеження категорією' },
  ...(references.value?.categories || []).filter(category => category.is_effectively_visible).map(category => ({
    value: category.slug,
    label: `${category.name} · ${category.slug}`,
  })),
])
const attributeValues = computed(() => new Map(
  (references.value?.attributes || []).flatMap(attribute => attribute.values.map(value => [
    value.id,
    `${attribute.name} · ${value.name}`,
  ] as const)),
))
const attributeValueOptions = computed<BaseSelectOption[]>(() => [...attributeValues.value]
  .filter(([id]) => !form.filters.attribute_value_ids.includes(id))
  .map(([value, label]) => ({ value, label })))
const addAttributeValue = (value: BaseSelectValue) => {
  if (typeof value !== 'number' || form.filters.attribute_value_ids.length >= 40) return
  form.filters.attribute_value_ids = [...new Set([...form.filters.attribute_value_ids, value])].sort((a, b) => a - b)
}
const removeAttributeValue = (id: number) => {
  form.filters.attribute_value_ids = form.filters.attribute_value_ids.filter(value => value !== id)
}
const booleanOptions = [
  { value: null, label: 'Усі товари' },
  { value: true, label: 'Так' },
  { value: false, label: 'Ні' },
] satisfies BaseSelectOption[]
const sortOptions: BaseSelectOption[] = [
  { value: 'newest', label: 'Спочатку новіші' },
  { value: 'price_asc', label: 'Спочатку дешевші' },
  { value: 'price_desc', label: 'Спочатку дорожчі' },
]
const statusOptions: BaseSelectOption[] = [
  { value: 'draft', label: 'Чернетка' },
  { value: 'published', label: 'Опубліковано' },
]
const kindOptions: BaseSelectOption[] = [
  { value: 'campaign', label: 'Кампанія' },
  { value: 'facet', label: 'Добірка за фільтрами' },
]

const setBrand = (value: BaseSelectValue) => { form.filters.brand_slug = typeof value === 'string' && value ? value : null }
const setCategory = (value: BaseSelectValue) => { form.filters.category_slug = typeof value === 'string' && value ? value : null }
const setFilterBoolean = (field: 'is_top' | 'in_stock', value: BaseSelectValue) => {
  form.filters[field] = typeof value === 'boolean' ? value : null
}
const setSort = (value: BaseSelectValue) => {
  if (value === 'newest' || value === 'price_asc' || value === 'price_desc') form.filters.sort = value
}
const setKind = (value: BaseSelectValue) => {
  if (value === 'campaign' || value === 'facet') form.page_kind = value
}
const setStatus = (value: BaseSelectValue) => {
  if (value === 'draft' || value === 'published') form.publication_status = value
}
const setSlug = (value: BaseSelectValue) => {
  form.slug = typeof value === 'string' ? value : ''
  if (!slugSyncing.value) slugManuallyEdited.value = true
}

const contentLength = computed(() => {
  const text = (value: string | null | undefined) => (value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().length
  const uk = text(form.intro_uk) + text(form.content_uk)
  const en = text(form.intro_en || form.intro_uk) + text(form.content_en || form.content_uk)
  return Math.min(uk, en)
})
const readyForIndex = computed(() => contentLength.value >= 160)
const scheduleReady = computed(() => !form.starts_on || !form.ends_on || form.ends_on >= form.starts_on)
const scheduleError = computed(() => !scheduleReady.value ? 'Дата завершення має бути не раніше за дату початку.' : '')
const lifecycleLabel = computed(() => record.value ? shopEditorialLifecycleLabel(record.value.lifecycle) : '')

const buildPayload = (): ShopEditorialPayload => ({
  page_kind: form.page_kind,
  slug: cleanOptional(form.slug),
  title_uk: form.title_uk.trim(),
  title_en: cleanOptional(form.title_en),
  intro_uk: form.intro_uk.trim(),
  intro_en: cleanOptional(form.intro_en),
  content_uk: form.content_uk.trim(),
  content_en: cleanOptional(form.content_en),
  seo_title_uk: cleanOptional(form.seo_title_uk),
  seo_title_en: cleanOptional(form.seo_title_en),
  seo_description_uk: cleanOptional(form.seo_description_uk),
  seo_description_en: cleanOptional(form.seo_description_en),
  filters: {
    ...form.filters,
    price_min: cleanPrice(form.filters.price_min),
    price_max: cleanPrice(form.filters.price_max),
  },
  publication_status: form.publication_status,
  is_indexable: form.is_indexable,
  publish_on: cleanOptional(form.publish_on),
  starts_on: cleanOptional(form.starts_on),
  ends_on: cleanOptional(form.ends_on),
  keep_after_end: form.keep_after_end,
})

const save = async () => {
  if (saving.value || !dirty.value || !scheduleReady.value) return
  saving.value = true
  try {
    const body = buildPayload()
    const saved = await api<ShopEditorialPage>(props.pageId
      ? `/backoffice/shop-editorial/pages/${props.pageId}`
      : '/backoffice/shop-editorial/pages', {
      method: props.pageId ? 'PUT' : 'POST',
      body,
    })
    if (!props.pageId) {
      toast.success('Редакційну сторінку створено.')
      await router.push({ path: `/shop-editorial/${saved.id}`, query: { return_to: returnTo.value } })
      return
    }
    syncForm(saved)
    toast.success('Зміни збережено.')
    await refresh()
  }
  catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося зберегти редакційну сторінку.'))
  }
  finally {
    saving.value = false
  }
}

onBeforeRouteLeave(() => {
  if (!dirty.value || saving.value) return
  return window.confirm('Є незбережені зміни. Залишити сторінку без збереження?')
})
</script>

<template>
  <div class="mx-auto max-w-5xl space-y-5">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <NuxtLink :to="returnTo" class="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-ui-primary hover:underline">
          <ArrowLeftIcon class="h-4 w-4" aria-hidden="true" /> До сторінок магазину
        </NuxtLink>
        <p class="mt-2 text-sm text-ui-accent">Магазин / SEO</p>
        <h1 class="mt-1 text-2xl font-semibold text-ui-primary">{{ isNew ? 'Нова сторінка магазину' : (record?.title_uk || 'Редагування сторінки') }}</h1>
        <p v-if="record" class="mt-1 text-sm text-ui-secondary">{{ record.url_path }} · {{ lifecycleLabel }}</p>
      </div>
      <BaseBadge v-if="!isNew" :tone="record?.is_effectively_indexable ? 'success' : 'neutral'">
        {{ record?.is_effectively_indexable ? 'Готова до індексації' : 'Зараз не індексується' }}
      </BaseBadge>
    </header>

    <p v-if="errorText" class="rounded-xl border border-ui-danger bg-ui-danger-surface px-4 py-3 text-sm text-ui-danger" role="alert">
      {{ errorText }}
      <BaseButton v-if="referencesError" class="ml-2 min-h-11" variant="neutral" size="sm" :loading="loadingReferences" @click="refreshReferences()">Завантажити фільтри</BaseButton>
      <BaseButton v-else class="ml-2 min-h-11" variant="neutral" size="sm" :loading="loadingPage" @click="refresh()">Спробувати ще раз</BaseButton>
    </p>

    <form v-if="!loadingPage && (!pageError || isNew)" class="space-y-5" @submit.prevent="save">
      <BaseCard as="section" padding="md" class="space-y-4">
        <div>
          <h2 class="text-lg font-semibold text-ui-primary">Текст і URL</h2>
          <p class="mt-1 text-sm text-ui-secondary">Український текст є основним. Англійські поля необов’язкові: якщо їх залишити порожніми, магазин покаже український текст.</p>
        </div>
        <div class="grid gap-4 md:grid-cols-2">
          <BaseSelect :model-value="form.page_kind" label="Тип сторінки" :options="kindOptions" @update:model-value="setKind" />
          <BaseInput :model-value="form.slug || ''" label="URL-ідентифікатор" maxlength="120" hint="Лише латинські літери, цифри й дефіси. Для нової сторінки заповнюється з українського заголовка." @update:model-value="setSlug" />
          <BaseInput v-model="form.title_uk" label="Заголовок українською" required minlength="2" maxlength="255" />
          <BaseInput v-model="form.title_en" label="Заголовок англійською (необов’язково)" maxlength="255" />
          <BaseTextarea v-model="form.intro_uk" label="Короткий вступ українською" rows="4" required minlength="10" maxlength="1500" />
          <BaseTextarea v-model="form.intro_en" label="Короткий вступ англійською (необов’язково)" rows="4" maxlength="1500" />
          <BaseTextarea v-model="form.content_uk" label="Основний текст українською" rows="8" required minlength="20" maxlength="20000" />
          <BaseTextarea v-model="form.content_en" label="Основний текст англійською (необов’язково)" rows="8" maxlength="20000" />
        </div>
      </BaseCard>

      <BaseCard as="section" padding="md" class="space-y-4">
        <div>
          <h2 class="text-lg font-semibold text-ui-primary">Добірка товарів</h2>
          <p class="mt-1 text-sm text-ui-secondary">Параметри використовуються у каталозі. Для типу «Добірка за фільтрами» виберіть хоча б одну умову.</p>
        </div>
        <div class="grid gap-4 md:grid-cols-2">
          <BaseSearchableSelect
            :model-value="form.filters.brand_slug || ''"
            :options="brandOptions"
            label="Бренд"
            search-label="Знайти бренд"
            :disabled="loadingReferences"
            @update:model-value="setBrand"
          />
          <BaseSearchableSelect
            :model-value="form.filters.category_slug || ''"
            :options="categoryOptions"
            label="Категорія"
            search-label="Знайти категорію"
            :disabled="loadingReferences"
            @update:model-value="setCategory"
          />
          <div class="space-y-2 md:col-span-2">
            <BaseSearchableSelect
              :model-value="null"
              :options="attributeValueOptions"
              label="Значення атрибутів"
              placeholder="Додати значення"
              search-label="Знайти атрибут або значення"
              :disabled="loadingReferences || form.filters.attribute_value_ids.length >= 40"
              @update:model-value="addAttributeValue"
            />
            <ul v-if="form.filters.attribute_value_ids.length" class="flex flex-wrap gap-2">
              <li v-for="id in form.filters.attribute_value_ids" :key="id">
                <BaseButton
                  type="button"
                  size="lg"
                  variant="secondary"
                  :aria-label="`Прибрати ${attributeValues.get(id) || id} з добірки`"
                  @click="removeAttributeValue(id)"
                >{{ attributeValues.get(id) || `Значення №${id}` }} <span aria-hidden="true">×</span></BaseButton>
              </li>
            </ul>
          </div>
          <BaseInput v-model="form.filters.price_min" type="number" min="0" max="1000000000" step="0.01" label="Мінімальна ціна, грн" />
          <BaseInput v-model="form.filters.price_max" type="number" min="0" max="1000000000" step="0.01" label="Максимальна ціна, грн" />
          <BaseSelect :model-value="form.filters.is_top" label="Рекомендовані товари" :options="booleanOptions" @update:model-value="setFilterBoolean('is_top', $event)" />
          <BaseSelect :model-value="form.filters.in_stock" label="Наявність" :options="booleanOptions.map((option, index) => index === 0 ? { ...option, label: 'Будь-яка наявність' } : option)" @update:model-value="setFilterBoolean('in_stock', $event)" />
          <BaseSelect :model-value="form.filters.sort" label="Порядок товарів" :options="sortOptions" @update:model-value="setSort" />
        </div>
      </BaseCard>

      <BaseCard as="section" padding="md" class="space-y-4">
        <div>
          <h2 class="text-lg font-semibold text-ui-primary">Публікація й строки</h2>
          <p class="mt-1 text-sm text-ui-secondary">Дати тлумачаться за київським календарем. Кінцева дата включно; після неї кампанію можна зняти або залишити корисну щорічну добірку.</p>
        </div>
        <div class="grid gap-4 md:grid-cols-2">
          <BaseSelect :model-value="form.publication_status" label="Стан" :options="statusOptions" @update:model-value="setStatus" />
          <BaseLitopisDatePicker v-model="form.publish_on" label="Опублікувати з дати (необов’язково)" />
          <BaseLitopisDatePicker v-model="form.starts_on" label="Початок кампанії (необов’язково)" />
          <BaseLitopisDatePicker v-model="form.ends_on" label="Завершення кампанії (необов’язково)" :min="form.starts_on" />
        </div>
        <p v-if="scheduleError" class="text-sm text-ui-danger" role="alert">{{ scheduleError }}</p>
        <BaseToggle v-model="form.keep_after_end" label="Залишити сторінку доступною після завершення кампанії" />
        <p v-if="record" class="text-sm text-ui-muted">Поточний етап: {{ lifecycleLabel }}.</p>
      </BaseCard>

      <BaseCard as="section" padding="md" class="space-y-4">
        <div>
          <h2 class="text-lg font-semibold text-ui-primary">Пошуковий вигляд</h2>
          <p class="mt-1 text-sm text-ui-secondary">Щоб індексувати сторінку, потрібні опублікований стан і змістовний текст. Порожні англійські поля використовують український варіант.</p>
        </div>
        <div class="grid gap-4 md:grid-cols-2">
          <BaseInput v-model="form.seo_title_uk" label="Пошуковий заголовок українською" maxlength="255" />
          <BaseInput v-model="form.seo_title_en" label="Пошуковий заголовок англійською (необов’язково)" maxlength="255" />
          <BaseTextarea v-model="form.seo_description_uk" label="Пошуковий опис українською" rows="3" maxlength="500" />
          <BaseTextarea v-model="form.seo_description_en" label="Пошуковий опис англійською (необов’язково)" rows="3" maxlength="500" />
        </div>
        <BaseToggle v-model="form.is_indexable" label="Дозволити індексацію пошуковими системами" />
        <p class="text-sm text-ui-muted" aria-live="polite">{{ readyForIndex ? 'Обсяг тексту достатній для індексації.' : 'Для індексації потрібно щонайменше 160 знаків вступу й основного тексту.' }}</p>
      </BaseCard>

      <div class="flex flex-wrap items-center justify-between gap-3">
        <p class="text-sm text-ui-muted" aria-live="polite">{{ dirty ? 'Є незбережені зміни' : 'Усі зміни збережено' }}</p>
        <BaseButton type="submit" variant="primary" size="lg" :loading="saving" :disabled="!dirty || !scheduleReady">
          {{ isNew ? 'Створити сторінку' : 'Зберегти зміни' }}
        </BaseButton>
      </div>
    </form>
  </div>
</template>
