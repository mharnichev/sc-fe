<script setup lang="ts">
import type { ShopEditorialBrand, ShopEditorialBrandForm, ShopEditorialBrandUpdateResult } from '~/types/shopEditorial'

const route = useRoute()
const api = useApi()
const toast = useBaseToastNotification()
const { apiErrorMessage } = useBookingFormatting()
const id = Number(route.params.id)
if (!Number.isSafeInteger(id) || id < 1) throw createError({ statusCode: 404, statusMessage: 'Brand not found' })

const { data: brand, pending, error, refresh } = await useAsyncData(
  `backoffice-brand-editorial-${id}`,
  () => api<ShopEditorialBrand>(`/backoffice/shop-editorial/brands/${id}`),
)

const form = reactive<ShopEditorialBrandForm>({
  description: '',
  description_uk: '',
  description_en: '',
  history_uk: '',
  history_en: '',
  seo_title_uk: '',
  seo_title_en: '',
  seo_description_uk: '',
  seo_description_en: '',
  is_indexable: true,
})
const savedForm = ref('')
const saving = ref(false)
const dirty = computed(() => savedForm.value !== JSON.stringify(form))

const syncForm = (value: ShopEditorialBrand | null | undefined) => {
  if (!value) return
  Object.assign(form, {
    description: value.description ?? '',
    description_uk: value.description_uk ?? '',
    description_en: value.description_en ?? '',
    history_uk: value.history_uk ?? '',
    history_en: value.history_en ?? '',
    seo_title_uk: value.seo_title_uk ?? '',
    seo_title_en: value.seo_title_en ?? '',
    seo_description_uk: value.seo_description_uk ?? '',
    seo_description_en: value.seo_description_en ?? '',
    is_indexable: value.is_indexable,
  })
  savedForm.value = JSON.stringify(form)
}
watch(brand, syncForm, { immediate: true })

const save = async () => {
  if (!brand.value || saving.value || !dirty.value) return
  saving.value = true
  try {
    const saved = await api<ShopEditorialBrandUpdateResult>(`/backoffice/shop-editorial/brands/${id}`, {
      method: 'PUT',
      body: {
        description: form.description.trim() || null,
        description_uk: form.description_uk.trim() || null,
        description_en: form.description_en.trim() || null,
        history_uk: form.history_uk.trim() || null,
        history_en: form.history_en.trim() || null,
        seo_title_uk: form.seo_title_uk.trim() || null,
        seo_title_en: form.seo_title_en.trim() || null,
        seo_description_uk: form.seo_description_uk.trim() || null,
        seo_description_en: form.seo_description_en.trim() || null,
        is_indexable: form.is_indexable,
      },
    })
    syncForm(saved)
    toast.success('Пошукові дані бренду збережено.')
    await refresh()
  }
  catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося зберегти пошукові дані бренду.'))
  }
  finally {
    saving.value = false
  }
}

onBeforeRouteLeave(() => {
  if (!dirty.value || saving.value) return
  return window.confirm('Є незбережені зміни. Залишити сторінку без збереження?')
})

const contentLength = computed(() => Math.max(
  (form.description_uk || form.description || '').replace(/<[^>]*>/g, ' ').trim().length + (form.history_uk || '').trim().length,
  (form.description_en || '').replace(/<[^>]*>/g, ' ').trim().length + (form.history_en || '').trim().length,
))
const searchPolicyReady = computed(() => form.is_indexable && contentLength.value >= 160)
</script>

<template>
  <div class="mx-auto max-w-5xl space-y-6">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <NuxtLink to="/brands" class="text-sm font-medium text-ui-primary hover:underline">← До брендів</NuxtLink>
        <p class="mt-3 text-sm text-ui-accent">Каталог / Бренди</p>
        <h1 class="mt-1 text-2xl font-semibold text-ui-primary">{{ brand?.name || 'Пошукові дані бренду' }}</h1>
      </div>
      <BaseBadge :tone="searchPolicyReady ? 'success' : 'neutral'">
        {{ searchPolicyReady ? 'Вміст готовий до індексації' : 'Сторінка не індексується' }}
      </BaseBadge>
    </header>

    <div v-if="pending" role="status" class="text-sm text-ui-muted">Завантажуємо дані бренду…</div>
    <div v-else-if="error" role="alert" class="space-y-3 text-sm text-ui-danger">
      <p>Не вдалося завантажити пошукові дані бренду.</p>
      <BaseButton variant="neutral" size="lg" :loading="pending" @click="refresh()">Спробувати ще раз</BaseButton>
    </div>

    <form v-else-if="brand" class="space-y-6" @submit.prevent="save">
      <section class="space-y-4 rounded-xl border border-ui bg-ui-surface p-5">
        <div>
          <h2 class="text-lg font-semibold text-ui-primary">Текст сторінки</h2>
          <p class="mt-1 text-sm text-ui-secondary">Цей текст допомагає покупцям зрозуміти, чим відомий бренд. Англійський переклад необов’язковий: магазин покаже український текст, якщо перекладу немає.</p>
        </div>
        <div class="grid gap-4 md:grid-cols-2">
          <BaseTextarea v-model="form.description_uk" label="Опис українською" rows="5" />
          <BaseTextarea v-model="form.description_en" label="Опис англійською (необов’язково)" rows="5" />
          <BaseTextarea v-model="form.history_uk" label="Історія українською" rows="5" />
          <BaseTextarea v-model="form.history_en" label="Історія англійською (необов’язково)" rows="5" />
        </div>
        <details class="text-sm text-ui-secondary">
          <summary class="cursor-pointer font-medium">Загальний опис</summary>
          <BaseTextarea v-model="form.description" class="mt-3" label="Опис без прив’язки до мови" rows="3" />
        </details>
      </section>

      <section class="space-y-4 rounded-xl border border-ui bg-ui-surface p-5">
        <div>
          <h2 class="text-lg font-semibold text-ui-primary">Вигляд у пошуку</h2>
          <p class="mt-1 text-sm text-ui-secondary">Якщо поля не заповнені, сторінка використовує назву та опис бренду.</p>
        </div>
        <div class="grid gap-4 md:grid-cols-2">
          <BaseInput v-model="form.seo_title_uk" label="Заголовок українською" maxlength="255" />
          <BaseInput v-model="form.seo_title_en" label="Заголовок англійською (необов’язково)" maxlength="255" />
          <BaseTextarea v-model="form.seo_description_uk" label="Опис українською" rows="3" maxlength="500" />
          <BaseTextarea v-model="form.seo_description_en" label="Опис англійською (необов’язково)" rows="3" maxlength="500" />
        </div>
        <BaseToggle v-model="form.is_indexable" label="Дозволити індексацію пошуковими системами" />
      </section>

      <div class="flex flex-wrap items-center justify-between gap-3">
        <p class="text-sm text-ui-muted" aria-live="polite">
          {{ dirty ? 'Є незбережені зміни' : 'Усі зміни збережено' }}
        </p>
        <BaseButton type="submit" variant="primary" size="lg" :loading="saving" :disabled="!dirty">
          Зберегти зміни
        </BaseButton>
      </div>
    </form>
  </div>
</template>
