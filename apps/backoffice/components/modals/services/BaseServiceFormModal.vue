<script setup lang="ts">
import type { ModalEvents } from '../../../utils/modal-registry'
import {
  ArrowPathIcon,
  BanknotesIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  DocumentTextIcon,
  LanguageIcon,
  TagIcon,
} from '@heroicons/vue/24/outline'
import type {
  BaseService,
  BaseServicePayload,
  LocalEditorialSeoOverrideUpdatePayload,
} from '~/composables/useBackofficeApi'

const props = defineProps<{
  modelValue: boolean
  service?: BaseService | null
}>()

const emit = defineEmits<ModalEvents<'service.form'>>()

const api = useBackofficeApi()
const toast = useBaseToastNotification()
const { apiErrorMessage } = useBookingFormatting()

const form = reactive<BaseServicePayload>({
  name: '',
  title_uk: '',
  title_en: '',
  description: null,
  description_uk: null,
  description_en: null,
  duration_minutes: 30,
  price: 0,
  is_active: true,
})
const formError = ref('')
const saving = ref(false)
const seoLoading = ref(false)
const seoError = ref('')
const emptySeoForm = (): LocalEditorialSeoOverrideUpdatePayload => ({
  seo_title_uk: null,
  seo_title_en: null,
  seo_description_uk: null,
  seo_description_en: null,
  social_title_uk: null,
  social_title_en: null,
  social_description_uk: null,
  social_description_en: null,
  social_image_url: null,
  is_indexable: true,
})
const seoForm = reactive<LocalEditorialSeoOverrideUpdatePayload>(emptySeoForm())

const editing = computed(() => props.service || null)

const fillForm = (service?: BaseService | null) => {
  form.title_uk = service?.title_uk || service?.name || ''
  form.name = form.title_uk
  form.title_en = service?.title_en || ''
  form.description_uk = service?.description_uk || service?.description || null
  form.description = form.description_uk
  form.description_en = service?.description_en || null
  form.duration_minutes = service?.duration_minutes || 30
  form.price = service ? Number(service.price) : 0
  form.is_active = service?.is_active ?? true
  formError.value = ''
}

const resetForm = async (service?: BaseService | null) => {
  fillForm(service)
  Object.assign(seoForm, emptySeoForm())
  seoError.value = ''
  if (!service) return

  seoLoading.value = true
  try {
    const seo = await api.adminGetLocalEditorialSeoOverride('base_service', service.id)
    Object.assign(seoForm, Object.fromEntries(Object.entries(seo).filter(([field]) => field in seoForm)))
  }
  catch (cause) {
    seoError.value = apiErrorMessage(cause, 'Не вдалося завантажити SEO-поля базової послуги.')
  }
  finally {
    seoLoading.value = false
  }
}

const validate = () => {
  if (!form.title_uk.trim()) return 'Назва українською обов’язкова.'
  if (!form.title_en.trim()) return 'Назва англійською обов’язкова.'
  if (!form.duration_minutes || Number(form.duration_minutes) <= 0) return 'Тривалість має бути більшою за 0.'
  if (Number(form.price) < 0) return 'Ціна має бути 0 або більше.'
  return ''
}

const servicePayload = () => ({
  ...form,
  name: form.title_uk.trim(),
  title_uk: form.title_uk.trim(),
  title_en: form.title_en.trim(),
  description: form.description_uk?.trim() || null,
  description_uk: form.description_uk?.trim() || null,
  description_en: form.description_en?.trim() || null,
  duration_minutes: Number(form.duration_minutes),
  price: Number(form.price),
})

const submit = async () => {
  if (!props.modelValue || saving.value || seoLoading.value || seoError.value) return
  formError.value = validate()
  if (formError.value) {
    toast.warning(formError.value)
    return
  }
  saving.value = true

  const isEditing = Boolean(editing.value)
  let savedService: BaseService
  try {
    if (editing.value) {
      savedService = await api.adminUpdateBaseService(editing.value.id, servicePayload())
    }
    else {
      savedService = await api.adminCreateBaseService(servicePayload())
    }
  }
  catch (cause) {
    formError.value = apiErrorMessage(cause, 'Не вдалося зберегти базову послугу.')
    toast.error(formError.value)
    saving.value = false
    return
  }

  emit('resolve', isEditing ? 'Базову послугу оновлено.' : 'Базову послугу створено.')
  try {
    await api.adminUpdateLocalEditorialSeoOverride('base_service', savedService.id, seoForm)
  }
  catch (cause) {
    toast.error(apiErrorMessage(cause, 'Послугу збережено, але SEO-поля не оновлено. Відкрийте її знову й повторіть спробу.'))
  }
  finally {
    saving.value = false
  }
}

watch(
  () => [props.modelValue, props.service] as const,
  ([open, service]) => {
    if (open) void resetForm(service)
  },
  { immediate: true },
)
</script>

<template>
  <BaseModal :close-disabled="saving" @after-leave="emit('after-leave')" :model-value="modelValue" max-width-class="max-w-2xl" @update:model-value="emit('update:modelValue', $event)" @close="formError = ''">
    <template #head="{ close: closeModal }">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p class="text-sm uppercase tracking-[0.25em] text-cyan-700">Послуги</p>
          <h2 class="mt-2 text-2xl font-semibold text-slate-900">{{ editing ? 'Редагувати базову послугу' : 'Створити базову послугу' }}</h2>
        </div>
        <ModalCloseButton :disabled="saving" @click="closeModal" />
      </div>
    </template>

    <template #body>
      <form class="space-y-5" @submit.prevent="submit">
        <div class="grid gap-4 md:grid-cols-2">
          <label class="space-y-2 text-sm text-slate-700">
            <span class="inline-flex items-center gap-2 font-medium">
              <TagIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
              Назва українською
            </span>
            <span class="relative block">
              <TagIcon class="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-current opacity-55" aria-hidden="true" />
              <BaseInput v-model="form.title_uk" required class="w-full rounded-2xl border border-slate-300 py-3 pl-11 pr-4" />
            </span>
          </label>
          <label class="space-y-2 text-sm text-slate-700">
            <span class="inline-flex items-center gap-2 font-medium">
              <LanguageIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
              Назва англійською
            </span>
            <span class="relative block">
              <LanguageIcon class="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-current opacity-55" aria-hidden="true" />
              <BaseInput v-model="form.title_en" required class="w-full rounded-2xl border border-slate-300 py-3 pl-11 pr-4" />
            </span>
          </label>
        </div>
        <div class="grid gap-4 md:grid-cols-2">
          <label class="space-y-2 text-sm text-slate-700">
            <span class="inline-flex items-center gap-2 font-medium">
              <DocumentTextIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
              Опис українською
            </span>
            <span class="relative block">
              <DocumentTextIcon class="pointer-events-none absolute left-4 top-4 h-4 w-4 text-current opacity-55" aria-hidden="true" />
              <BaseTextarea v-model="form.description_uk" rows="4" class="w-full rounded-2xl border border-slate-300 py-3 pl-11 pr-4" />
            </span>
          </label>
          <label class="space-y-2 text-sm text-slate-700">
            <span class="inline-flex items-center gap-2 font-medium">
              <DocumentTextIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
              Опис англійською
            </span>
            <span class="relative block">
              <DocumentTextIcon class="pointer-events-none absolute left-4 top-4 h-4 w-4 text-current opacity-55" aria-hidden="true" />
              <BaseTextarea v-model="form.description_en" rows="4" class="w-full rounded-2xl border border-slate-300 py-3 pl-11 pr-4" />
            </span>
          </label>
        </div>
        <div class="grid gap-4 md:grid-cols-2">
          <label class="space-y-2 text-sm text-slate-700">
            <span class="inline-flex items-center gap-2 font-medium">
              <ClockIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
              Тривалість, хвилини
            </span>
            <span class="relative block">
              <ClockIcon class="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-current opacity-55" aria-hidden="true" />
              <BaseInput v-model.number="form.duration_minutes" required type="number" min="1" class="w-full rounded-2xl border border-slate-300 py-3 pl-11 pr-4" />
            </span>
          </label>
          <label class="space-y-2 text-sm text-slate-700">
            <span class="inline-flex items-center gap-2 font-medium">
              <BanknotesIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
              Ціна
            </span>
            <span class="relative block">
              <BanknotesIcon class="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-current opacity-55" aria-hidden="true" />
              <BaseInput v-model.number="form.price" required type="number" min="0" step="0.01" class="w-full rounded-2xl border border-slate-300 py-3 pl-11 pr-4" />
            </span>
          </label>
        </div>
        <div class="rounded-2xl border border-slate-200 px-4 py-3">
          <BaseToggle v-model="form.is_active" label="Послуга активна" />
        </div>
        <section class="space-y-4 rounded-2xl border border-slate-200 p-4">
          <div>
            <h3 class="font-semibold text-slate-900">Пошуковий вигляд і поширення</h3>
            <p class="mt-1 text-sm leading-6 text-slate-600">Порожні поля залишають наявні заголовок і опис сторінки.</p>
          </div>
          <p v-if="seoLoading" class="text-sm text-slate-600">Завантаження SEO-полів…</p>
          <p v-if="seoError" class="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">{{ seoError }}</p>
          <div class="grid gap-4 md:grid-cols-2">
            <fieldset class="space-y-3">
              <legend class="mb-2 text-sm font-medium text-slate-700">Українська</legend>
              <BaseInput v-model="seoForm.seo_title_uk" label="Заголовок для пошуку" :disabled="seoLoading" />
              <BaseTextarea v-model="seoForm.seo_description_uk" label="Опис для пошуку" rows="3" :disabled="seoLoading" />
              <BaseInput v-model="seoForm.social_title_uk" label="Заголовок для поширення" :disabled="seoLoading" />
              <BaseTextarea v-model="seoForm.social_description_uk" label="Опис для поширення" rows="3" :disabled="seoLoading" />
            </fieldset>
            <fieldset class="space-y-3">
              <legend class="mb-2 text-sm font-medium text-slate-700">English</legend>
              <BaseInput v-model="seoForm.seo_title_en" label="Search title" :disabled="seoLoading" />
              <BaseTextarea v-model="seoForm.seo_description_en" label="Search description" rows="3" :disabled="seoLoading" />
              <BaseInput v-model="seoForm.social_title_en" label="Share title" :disabled="seoLoading" />
              <BaseTextarea v-model="seoForm.social_description_en" label="Share description" rows="3" :disabled="seoLoading" />
            </fieldset>
          </div>
          <BaseInput v-model="seoForm.social_image_url" label="Фото для поширення (необов’язково)" :disabled="seoLoading" />
          <BaseToggle v-model="seoForm.is_indexable" label="Дозволити пошуковим системам індексувати сторінку" :disabled="seoLoading" />
        </section>
        <div class="backoffice-modal-actions">
          <BaseButton type="submit" :disabled="saving || seoLoading || Boolean(seoError)" class="backoffice-modal-action-button backoffice-modal-action-primary">
            <CheckIcon v-if="!saving" class="h-4 w-4" aria-hidden="true" />
            {{ saving ? 'Збереження...' : 'Зберегти послугу' }}
          </BaseButton>
          <BaseButton type="button" class="backoffice-modal-action-button backoffice-modal-action-secondary" :disabled="seoLoading" @click="resetForm(editing)">
            <ArrowPathIcon class="h-4 w-4" aria-hidden="true" />
            Скинути
          </BaseButton>
        </div>
      </form>
    </template>
  </BaseModal>
</template>
