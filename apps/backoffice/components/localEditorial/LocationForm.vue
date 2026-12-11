<script setup lang="ts">
import {
  ArrowLeftIcon,
  GlobeAltIcon,
  MapPinIcon,
  PhotoIcon,
  PhoneIcon,
  QueueListIcon,
} from '@heroicons/vue/24/outline'
import type {
  LocalEditorialLocation,
  LocalEditorialLocationCreatePayload,
  LocalLocationHours,
} from '~/composables/useBackofficeApi'

const props = defineProps<{
  mode: 'create' | 'edit'
  initialValue?: LocalEditorialLocation | null
  busy?: boolean
}>()

const emit = defineEmits<{
  save: [payload: LocalEditorialLocationCreatePayload]
  cancel: []
}>()

const emptyHours = (): LocalLocationHours[] => [{ day_of_week: [1, 2, 3, 4, 5, 6, 7], opens: '09:30', closes: '20:00' }]
const emptyForm = (): LocalEditorialLocationCreatePayload => ({
  slug: '',
  name_uk: '',
  name_en: '',
  city_uk: '',
  city_en: '',
  address_uk: '',
  address_en: '',
  phone: '',
  opening_hours: emptyHours(),
  map_url: '',
  photo_url: null,
  photo_alt_uk: null,
  photo_alt_en: null,
  seo_title_uk: null,
  seo_title_en: null,
  seo_description_uk: null,
  seo_description_en: null,
  social_title_uk: null,
  social_title_en: null,
  social_description_uk: null,
  social_description_en: null,
  social_image_url: null,
  is_published: false,
  is_indexable: true,
})

const form = reactive<LocalEditorialLocationCreatePayload>(emptyForm())
const formError = ref('')
const urlPath = computed(() => props.initialValue?.public_path || (form.slug ? `/locations/${form.slug}` : '/locations/…'))

const fillForm = (location?: LocalEditorialLocation | null) => {
  const values = emptyForm()
  if (location) {
    Object.assign(values, Object.fromEntries(Object.entries(location).filter(([key]) => key in values)))
    values.opening_hours = location.opening_hours.map(entry => ({ ...entry, day_of_week: [...entry.day_of_week] }))
  }
  Object.assign(form, values)
  formError.value = ''
}

const normalizeOptional = (value: string | null) => value?.trim() || null

const validate = () => {
  if (!form.slug.trim()) return 'URL-ідентифікатор обов’язковий.'
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug.trim())) return 'URL-ідентифікатор має містити латинські літери, цифри та дефіси.'
  if (!form.name_uk.trim() || !form.name_en.trim()) return 'Додайте назву українською та англійською.'
  if (!form.city_uk.trim() || !form.city_en.trim()) return 'Додайте назву міста українською та англійською.'
  if (!form.address_uk.trim() || !form.address_en.trim()) return 'Додайте адресу українською та англійською.'
  if (!form.phone.trim()) return 'Додайте номер телефону.'
  if (!/^https?:\/\//i.test(form.map_url.trim())) return 'Посилання на карту має починатися з http:// або https://.'
  if (form.is_published && !form.photo_url?.trim()) return 'Для опублікованої сторінки потрібне фото.'
  if (!form.opening_hours.length) return 'Додайте принаймні один рядок графіка роботи.'

  const scheduledDays = new Set<number>()
  for (const entry of form.opening_hours) {
    if (!entry.day_of_week.length) return 'Виберіть дні для кожного рядка графіка.'
    if (!entry.opens || !entry.closes || entry.opens >= entry.closes) return 'Години роботи мають бути в межах одного дня.'
    for (const day of entry.day_of_week) {
      if (scheduledDays.has(day)) return 'Кожен день може бути лише в одному рядку графіка.'
      scheduledDays.add(day)
    }
  }
  return ''
}

const submit = () => {
  formError.value = validate()
  if (formError.value) return

  emit('save', {
    ...form,
    slug: form.slug.trim().toLowerCase(),
    name_uk: form.name_uk.trim(),
    name_en: form.name_en.trim(),
    city_uk: form.city_uk.trim(),
    city_en: form.city_en.trim(),
    address_uk: form.address_uk.trim(),
    address_en: form.address_en.trim(),
    phone: form.phone.trim(),
    map_url: form.map_url.trim(),
    photo_url: normalizeOptional(form.photo_url),
    photo_alt_uk: normalizeOptional(form.photo_alt_uk),
    photo_alt_en: normalizeOptional(form.photo_alt_en),
    seo_title_uk: normalizeOptional(form.seo_title_uk),
    seo_title_en: normalizeOptional(form.seo_title_en),
    seo_description_uk: normalizeOptional(form.seo_description_uk),
    seo_description_en: normalizeOptional(form.seo_description_en),
    social_title_uk: normalizeOptional(form.social_title_uk),
    social_title_en: normalizeOptional(form.social_title_en),
    social_description_uk: normalizeOptional(form.social_description_uk),
    social_description_en: normalizeOptional(form.social_description_en),
    social_image_url: normalizeOptional(form.social_image_url),
  })
}

watch(() => props.initialValue, location => fillForm(location), { immediate: true })
</script>

<template>
  <form class="space-y-4" @submit.prevent="submit">
    <BaseCard as="section" padding="sm" class="space-y-4">
      <div>
        <h2 class="text-base font-semibold text-ui-primary">Основні дані</h2>
        <p class="mt-1 text-sm leading-6 text-ui-secondary">Вкажіть місце, контакти й шлях публічної сторінки.</p>
      </div>
      <div class="grid gap-3 md:grid-cols-2">
        <BaseInput
          v-model="form.slug"
          label="URL-ідентифікатор"
          required
          :disabled="mode === 'edit'"
          hint="Після створення URL не змінюється. Використовуйте латинські літери та дефіси."
        />
        <p v-if="mode === 'edit'" class="text-xs leading-5 text-ui-secondary">
          Щоб перенести сторінку, створіть нову локацію, зніміть цю з публікації та додайте перенаправлення з її старого URL на сторінці
          <NuxtLink to="/redirects" class="font-medium text-ui-primary underline underline-offset-2">перенаправлень</NuxtLink>.
        </p>
        <BaseField label="Публічний URL" as="div">
          <div class="flex min-h-11 items-center gap-2 rounded-xl border border-ui-border bg-ui-surface px-3 text-sm text-ui-secondary">
            <GlobeAltIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
            <a :href="urlPath" target="_blank" class="break-all font-medium text-ui-primary underline-offset-4 hover:underline">{{ urlPath }}</a>
          </div>
        </BaseField>
        <BaseInput v-model="form.name_uk" label="Назва українською" required />
        <BaseInput v-model="form.name_en" label="Назва англійською" required />
        <BaseInput v-model="form.city_uk" label="Місто українською" required />
        <BaseInput v-model="form.city_en" label="Місто англійською" required />
        <BaseInput v-model="form.address_uk" label="Адреса українською" required />
        <BaseInput v-model="form.address_en" label="Адреса англійською" required />
        <BaseInput v-model="form.phone" type="tel" label="Телефон" required>
          <template #icon><PhoneIcon class="h-4 w-4" aria-hidden="true" /></template>
        </BaseInput>
        <BaseInput v-model="form.map_url" type="url" label="Посилання на карту" required>
          <template #icon><MapPinIcon class="h-4 w-4" aria-hidden="true" /></template>
        </BaseInput>
        <BaseInput v-model="form.photo_url" label="Шлях або URL фото" :required="form.is_published">
          <template #icon><PhotoIcon class="h-4 w-4" aria-hidden="true" /></template>
        </BaseInput>
        <BaseInput v-model="form.social_image_url" label="Фото для поширення (необов’язково)" />
        <BaseInput v-model="form.photo_alt_uk" label="Опис фото українською" />
        <BaseInput v-model="form.photo_alt_en" label="Опис фото англійською" />
      </div>
    </BaseCard>

    <BaseCard as="section" padding="sm" class="space-y-4">
      <div class="flex items-start gap-2">
        <QueueListIcon class="mt-0.5 h-5 w-5 shrink-0 text-ui-accent" aria-hidden="true" />
        <div>
          <h2 class="text-base font-semibold text-ui-primary">Графік роботи</h2>
          <p class="mt-1 text-sm leading-6 text-ui-secondary">В одному рядку можна об’єднати дні з однаковими годинами.</p>
        </div>
      </div>
      <LocalEditorialLocationHoursEditor v-model="form.opening_hours" />
    </BaseCard>

    <BaseCard as="section" padding="sm" class="space-y-4">
      <div>
        <h2 class="text-base font-semibold text-ui-primary">Пошуковий вигляд і поширення</h2>
        <p class="mt-1 text-sm leading-6 text-ui-secondary">Порожні поля використовують назву та адресу сторінки.</p>
      </div>
      <div class="grid gap-4 lg:grid-cols-2">
        <fieldset class="space-y-3 rounded-xl border border-ui-border p-3">
          <legend class="px-1 text-sm font-medium text-ui-primary">Українська</legend>
          <BaseInput v-model="form.seo_title_uk" label="Заголовок для пошуку" />
          <BaseTextarea v-model="form.seo_description_uk" label="Опис для пошуку" rows="3" />
          <BaseInput v-model="form.social_title_uk" label="Заголовок для поширення" />
          <BaseTextarea v-model="form.social_description_uk" label="Опис для поширення" rows="3" />
        </fieldset>
        <fieldset class="space-y-3 rounded-xl border border-ui-border p-3">
          <legend class="px-1 text-sm font-medium text-ui-primary">English</legend>
          <BaseInput v-model="form.seo_title_en" label="Search title" />
          <BaseTextarea v-model="form.seo_description_en" label="Search description" rows="3" />
          <BaseInput v-model="form.social_title_en" label="Share title" />
          <BaseTextarea v-model="form.social_description_en" label="Share description" rows="3" />
        </fieldset>
      </div>
    </BaseCard>

    <BaseCard as="section" padding="sm" class="space-y-3">
      <h2 class="text-base font-semibold text-ui-primary">Публікація</h2>
      <BaseToggle v-model="form.is_published" label="Опублікувати сторінку" />
      <BaseToggle v-model="form.is_indexable" label="Дозволити пошуковим системам індексувати сторінку" />
      <p class="text-xs leading-5 text-ui-muted">Чернетки не відкриваються публічно. Вимкнення індексації додає noindex і прибирає сторінку з мапи сайту.</p>
    </BaseCard>

    <p v-if="formError" class="ui-status-danger rounded-xl px-3 py-2 text-sm" role="alert">{{ formError }}</p>
    <div class="flex flex-wrap gap-2">
      <BaseButton type="submit" :disabled="busy" class="min-h-11">
        {{ busy ? 'Збереження…' : mode === 'create' ? 'Створити сторінку' : 'Зберегти зміни' }}
      </BaseButton>
      <BaseButton type="button" variant="secondary" class="min-h-11" @click="emit('cancel')">
        <ArrowLeftIcon class="h-4 w-4" aria-hidden="true" />
        Назад
      </BaseButton>
    </div>
  </form>
</template>
