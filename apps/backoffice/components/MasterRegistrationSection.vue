<script setup lang="ts">
interface Registration {
  id: number
  email: string
  first_name: string
  last_name: string
  first_name_en: string
  last_name_en: string
  phone: string
  description: string
  start_date: string
  submitted_at: string
  has_avatar: boolean
}

type ImageKind = 'photo' | 'avatar'
const props = defineProps<{ canManageMasters: boolean, registrationId?: number | null }>()

const emit = defineEmits<{ 'open-master': [id: number], approved: [] }>()
const api = useApi()
const endpoint = '/backoffice/master-registrations'
const registrations = ref<Registration[]>([])
const loading = ref(false)
const listError = ref('')
const selection = ref<Registration | null>(null)
const photoUrls = reactive<Partial<Record<ImageKind, string>>>({})
const photoErrors = reactive<Partial<Record<ImageKind, boolean>>>({})
const photoAttempt = ref(0)
const approving = ref(false)
const approvalError = ref('')
const approved = ref<{ masterId: number, registration: Registration } | null>(null)
const dateTime = new Intl.DateTimeFormat('uk-UA', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Kyiv' })

const profileFields = [
  { key: 'email', label: 'Email' },
  { key: 'phone', label: 'Телефон' },
  { key: 'start_date', label: 'Дата початку роботи' },
  { key: 'description', label: 'Про себе' },
] as const
const imageLabels = { photo: 'Портрет', avatar: 'Аватар' }
const imageKinds = computed<ImageKind[]>(() => selection.value?.has_avatar ? ['photo', 'avatar'] : ['photo'])

function failureStatus(cause: unknown) {
  return (cause as { status?: number } | null)?.status
}

async function loadRegistrations() {
  if (loading.value || approving.value) return
  loading.value = true
  listError.value = ''
  try {
    registrations.value = await api<Registration[]>(endpoint, { cache: 'no-store' })
    selection.value = registrations.value.find(item => item.id === selection.value?.id) ?? null
  }
  catch {
    listError.value = 'Не вдалося завантажити заявки.'
  }
  finally {
    loading.value = false
  }
}

onMounted(loadRegistrations)

watch([() => props.registrationId, registrations], async ([id]) => {
  if (!id) return
  selection.value = registrations.value.find(item => item.id === id) ?? null
  if (!selection.value) return
  await nextTick()
  document.getElementById(`registration-review-${id}`)?.focus({ preventScroll: true })
  document.getElementById('master-registrations')?.scrollIntoView({ block: 'start' })
}, { flush: 'post' })

watch([selection, photoAttempt], ([item], _, onCleanup) => {
  if (!item) return
  const controller = new AbortController()
  const kinds = imageKinds.value
  onCleanup(() => {
    controller.abort()
    for (const kind of kinds) {
      if (photoUrls[kind]) URL.revokeObjectURL(photoUrls[kind])
      delete photoUrls[kind]
      delete photoErrors[kind]
    }
  })

  for (const kind of kinds) {
    void api<Blob>(`${endpoint}/${item.id}/photo/${kind}`, {
      responseType: 'blob',
      signal: controller.signal,
      cache: 'no-store',
    }).then((blob) => {
      if (!controller.signal.aborted) photoUrls[kind] = URL.createObjectURL(blob)
    }).catch(() => {
      if (!controller.signal.aborted) photoErrors[kind] = true
    })
  }
})

function review(item: Registration) {
  approvalError.value = ''
  selection.value = selection.value?.id === item.id ? null : item
}

async function approve() {
  const registration = selection.value
  if (!registration || approving.value || loading.value) return
  const { id } = registration
  approving.value = true
  approvalError.value = ''
  try {
    const result = await api<{ master_id: number }>(`${endpoint}/${id}/approve`, { method: 'POST', retry: 0 })
    approved.value = { masterId: result.master_id, registration }
    registrations.value = registrations.value.filter(item => item.id !== id)
    selection.value = null
    emit('approved')
  }
  catch (cause) {
    approvalError.value = failureStatus(cause) === 409
      ? 'Не вдалося схвалити заявку через конфлікт з наявним акаунтом. Перевірте список майстрів.'
      : 'Не вдалося схвалити заявку. Оновіть список або спробуйте ще раз.'
  }
  finally {
    approving.value = false
  }
}
</script>

<template>
  <BaseCard id="master-registrations" as="section" padding="lg" class="space-y-5" aria-labelledby="master-registration-heading">
    <h2 id="master-registration-heading" class="text-xl font-semibold text-ui-primary">Реєстрація майстрів</h2>
    <BaseNotice v-if="registrationId && !loading && !listError && !registrations.some(item => item.id === registrationId)" tone="info" role="status">Ця заявка вже опрацьована або недоступна. Оновіть список заявок.</BaseNotice>
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="font-semibold text-ui-primary">Заявки на розгляді</h3>
      <BaseButton variant="neutral" :loading="loading" :disabled="approving" @click="loadRegistrations">Оновити заявки</BaseButton>
    </div>
    <p v-if="listError" role="alert" class="ui-status-danger rounded-lg p-3 text-sm">{{ listError }}</p>

    <div v-if="approved" class="ui-status-success space-y-2 rounded-lg p-3 text-sm">
      <p role="status">
        Заявку схвалено. Майстер уже може увійти.
        {{ canManageMasters
          ? 'Налаштуйте графік, послуги та видимість, а потім активуйте майстра.'
          : 'Графік, послуги та видимість налаштовує суперадміністратор.' }}
      </p>
      <dl>
        <dt class="font-medium">Дата початку роботи</dt>
        <dd>{{ approved.registration.start_date }}</dd>
      </dl>
      <div v-if="canManageMasters" class="flex flex-wrap gap-2">
        <BaseButton variant="secondary" @click="emit('open-master', approved.masterId)">Відкрити картку майстра</BaseButton>
        <NuxtLink :to="`/masters/${approved.masterId}/services`" class="base-button base-button--neutral px-4 py-1 text-sm">Послуги майстра</NuxtLink>
        <NuxtLink to="/time-blocks" class="base-button base-button--neutral px-4 py-1 text-sm">Налаштувати доступність</NuxtLink>
      </div>
    </div>

    <p v-if="!loading && !listError && !registrations.length" class="text-sm text-ui-secondary">Немає заявок на розгляді.</p>
    <ul v-else-if="registrations.length" class="divide-y divide-ui">
      <li v-for="item in registrations" :key="item.id" class="space-y-3 py-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="min-w-0 break-words">
            <p class="font-medium text-ui-primary">{{ item.first_name }} {{ item.last_name }}</p>
            <p class="text-sm text-ui-secondary">{{ item.email }} · {{ dateTime.format(new Date(item.submitted_at)) }}</p>
          </div>
          <BaseButton
            :id="`registration-review-${item.id}`"
            variant="neutral"
            :disabled="approving || loading"
            :aria-expanded="selection?.id === item.id"
            @click="review(item)"
          >
            {{ selection?.id === item.id ? 'Згорнути' : 'Переглянути заявку' }}
          </BaseButton>
        </div>
        <div v-if="selection?.id === item.id" class="space-y-4">
          <dl class="grid gap-3 sm:grid-cols-2">
            <div>
              <dt class="text-sm text-ui-secondary">Ім’я та прізвище англійською</dt>
              <dd class="break-words text-ui-primary">{{ item.first_name_en }} {{ item.last_name_en }}</dd>
            </div>
            <div v-for="field in profileFields" :key="field.key">
              <dt class="text-sm text-ui-secondary">{{ field.label }}</dt>
              <dd class="whitespace-pre-wrap break-words text-ui-primary">{{ item[field.key] }}</dd>
            </div>
          </dl>
          <div class="flex flex-wrap gap-4">
            <figure v-for="kind in imageKinds" :key="kind" class="min-w-0 max-w-full space-y-1 text-sm text-ui-secondary">
              <figcaption>{{ imageLabels[kind] }}</figcaption>
              <img v-if="photoUrls[kind]" :src="photoUrls[kind]" :alt="imageLabels[kind]" class="max-h-60 max-w-full rounded-lg object-contain">
              <p v-else-if="photoErrors[kind]" role="status">Не вдалося завантажити зображення.</p>
              <p v-else role="status">Завантаження…</p>
            </figure>
            <p v-if="!item.has_avatar" class="text-sm text-ui-secondary">Аватар не додано.</p>
          </div>
          <BaseButton v-if="imageKinds.some(kind => photoErrors[kind])" variant="neutral" @click="photoAttempt++">Завантажити фото повторно</BaseButton>
          <p v-if="approvalError" role="alert" class="ui-status-danger rounded-lg p-3 text-sm">{{ approvalError }}</p>
          <BaseButton variant="success" :loading="approving" :disabled="loading" loading-label="Схвалення…" @click="approve">
            Схвалити заявку
          </BaseButton>
        </div>
      </li>
    </ul>
  </BaseCard>
</template>
