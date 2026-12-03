<script setup lang="ts">
import {
  ArrowLeftIcon,
  ArrowPathIcon,
  ArrowUpTrayIcon,
  CalendarDaysIcon,
  CameraIcon,
  CheckCircleIcon,
  EyeIcon,
  EyeSlashIcon,
  EnvelopeIcon,
  IdentificationIcon,
  InformationCircleIcon,
  LanguageIcon,
  LockClosedIcon,
  PaperAirplaneIcon,
  UserCircleIcon,
  UserIcon,
  XMarkIcon,
} from '@heroicons/vue/24/outline'

definePageMeta({ layout: false })
useHead({
  title: 'Реєстрація майстра · Soul Cuts',
  htmlAttrs: { lang: 'uk' },
  meta: [
    { name: 'robots', content: 'noindex' },
    { name: 'referrer', content: 'no-referrer' },
  ],
})

const config = useRuntimeConfig()
const registrationEndpoint = '/public/master-registrations'
const verification = ref<{ id: string, email: string } | null>(null)
const verificationHeading = ref<HTMLElement | null>(null)
const verificationCode = ref('')
const verificationError = ref('')
const verificationNotice = ref('')
const verificationExpired = ref(false)
const verifying = ref<'confirm' | 'resend' | null>(null)
const confirmRateLimit = useAuthRetryAfter()
const resendRateLimit = useAuthRetryAfter()
const { retrySeconds: confirmRetrySeconds } = confirmRateLimit
const { retrySeconds: resendRetrySeconds } = resendRateLimit
const pending = ref(false)
const submitted = ref(false)
const error = ref('')
const confirmation = ref<HTMLElement | null>(null)
const values = reactive<Record<string, string | number | null>>({})
const description = ref<string | null>('')
const visiblePasswords = reactive({ password: false, password_confirmation: false })
const passwordHelpOpen = ref(false)
const fields = [
  { name: 'first_name', icon: UserIcon, label: 'Ім’я', placeholder: 'Наприклад, Олена', autocomplete: 'given-name' },
  { name: 'last_name', icon: UserIcon, label: 'Прізвище', placeholder: 'Наприклад, Лук’яненко', autocomplete: 'family-name' },
  { name: 'first_name_en', icon: LanguageIcon, label: 'Ім’я англійською', placeholder: 'Наприклад, Olena' },
  { name: 'last_name_en', icon: LanguageIcon, label: 'Прізвище англійською', placeholder: 'Наприклад, Lukianenko' },
  { name: 'phone', label: 'Телефон' },
  { name: 'start_date', icon: CalendarDaysIcon, label: 'Дата початку роботи', hint: 'Наприклад, 15.12.2026.', type: 'date' as const },
  { name: 'password', visibility: 'password' as const, icon: LockClosedIcon, label: 'Пароль', placeholder: 'Створіть свій пароль', type: 'password' as const, autocomplete: 'new-password' },
  { name: 'password_confirmation', visibility: 'password_confirmation' as const, icon: LockClosedIcon, label: 'Повторіть пароль', placeholder: 'Введіть той самий пароль', type: 'password' as const, autocomplete: 'new-password' },
]
const passwordsMatch = computed(() => values.password === values.password_confirmation)
function checkPassword(password: string) {
  const characters = [...password]
  const distinct = new Set(characters.filter(character => /[\p{L}\p{N}\p{P}\p{S}]/u.test(character)))
  return [
    { label: 'Щонайменше 15 символів', met: characters.length >= 15 },
    { label: 'Не більше 72 байтів UTF-8', met: password.length > 0 && new TextEncoder().encode(password).length <= 72 },
    { label: 'Щонайменше 3 різні літери, цифри або знаки', met: distinct.size >= 3 },
  ]
}
const passwordChecks = computed(() => checkPassword(String(values.password ?? '')))
const passwordProgress = computed(() => passwordChecks.value.filter(check => check.met).length)

function closePasswordHelp(event: FocusEvent) {
  const field = event.currentTarget as HTMLElement
  if (!field.contains(event.relatedTarget as Node | null)) passwordHelpOpen.value = false
}

const images = [
  { key: 'photo', icon: CameraIcon, label: 'Портрет для профілю', tip: 'Вертикальний кадр. Залиште трохи простору над головою та покажіть плечі й верхню частину тулуба.' },
  { key: 'avatar', icon: UserCircleIcon, label: 'Аватар (необов’язково)', tip: 'Квадратний кадр. Розташуйте обличчя по центру й залиште трохи простору навколо нього.' },
] as const
type ImageKind = typeof images[number]['key']
const mimeTypes = ['image/jpeg', 'image/png', 'image/webp']
const uploads = reactive<Record<ImageKind, { file: File | null, url: string, error: string }>>({
  photo: { file: null, url: '', error: '' },
  avatar: { file: null, url: '', error: '' },
})

function selectFile(kind: ImageKind, event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  delete fieldErrors[kind]
  const upload = uploads[kind]
  if (!mimeTypes.includes(file.type) || file.size > 5 * 1024 * 1024 || file.size === 0) {
    upload.error = 'Оберіть файл JPEG, PNG або WebP розміром до 5 МіБ.'
    return
  }

  URL.revokeObjectURL(upload.url)
  Object.assign(upload, { file, url: URL.createObjectURL(file), error: '' })
}

function clearFile(kind: ImageKind) {
  delete fieldErrors[kind]
  URL.revokeObjectURL(uploads[kind].url)
  Object.assign(uploads[kind], { file: null, url: '', error: '' })
}

onBeforeUnmount(() => images.forEach(({ key }) => clearFile(key)))

const fieldNames = [
  'email', 'first_name', 'last_name', 'first_name_en', 'last_name_en',
  'phone', 'start_date', 'password', 'password_confirmation', 'description', 'photo', 'avatar',
] as const
type FieldName = typeof fieldNames[number]
const fieldErrors = reactive<Partial<Record<FieldName, string>>>({})
const errorSummary = ref<HTMLElement | null>(null)
const { handleRateLimit, retrySeconds, isCoolingDown } = useAuthRetryAfter()
const nameFields = new Set<FieldName>(['first_name', 'last_name', 'first_name_en', 'last_name_en'])
const controlCharacter = /[\p{C}\u2028\u2029]/u
const passwordRulesError = 'Пароль має містити щонайменше 15 символів, серед них 3 різні літери, цифри або знаки. Обмеження — 72 байти UTF-8.'
const phoneError = 'Введіть номер із кодом країни та 10–15 цифрами, наприклад +380 67 123 45 67.'
const namePunctuationError = 'Використовуйте літери, пробіли, апострофи, дефіси або крапки.'
const dateError = 'Вкажіть коректну дату початку роботи.'
const photoError = 'Оберіть коректне зображення JPEG, PNG або WebP без анімації, до 25 мегапікселів і 8192 пікселів на сторону.'
const kyivDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv', dateStyle: 'short' })

function isFieldName(value: unknown): value is FieldName {
  return fieldNames.some(name => name === value)
}

function clearFieldError(event: Event) {
  const name = (event.target as HTMLInputElement | HTMLTextAreaElement).name
  if (isFieldName(name)) delete fieldErrors[name]
  if (name === 'password') delete fieldErrors.password_confirmation
}

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
  const date = new Date(value)
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== value) return false
  const latest = new Date(`${kyivDate.format(new Date())}T00:00:00Z`)
  latest.setUTCDate(latest.getUTCDate() + 366)
  return value >= '2000-01-01' && date <= latest
}

function sanitizeRegistrationText(raw: string, name: FieldName) {
  const multiline = name === 'description'
  const text = multiline ? raw.replace(/\r\n?|[\u2028\u2029]/g, '\n') : raw
  if (controlCharacter.test(multiline ? text.replace(/[\n\t]/g, '') : text)) return null

  const normalized = text.normalize('NFC').trim()
  if (multiline) return normalized.split('\n').map(line => line.trimEnd()).join('\n')
  return nameFields.has(name) ? normalized.replace(/\p{Zs}+/gu, ' ') : normalized
}

function validName(value: string, english: boolean) {
  const alphabet = english ? /\p{Script=Latin}/u : /\p{Script=Cyrillic}/u
  const letter = (character: string) => /\p{L}/u.test(character) && alphabet.test(character)
  return value.replace(/\.$/, '').split(/(?:\. ?|[ '’ʼ‐‑-])/u).every((word) => {
    const characters = [...word]
    const first = characters[0]
    return Boolean(first && letter(first))
      && characters.every(character => letter(character) || /\p{M}/u.test(character))
  })
}

function validateRegistration(body: FormData) {
  for (const name of fieldNames) {
    delete fieldErrors[name]
    if (name === 'photo' || name === 'avatar') continue
    const raw = String(body.get(name) ?? '')
    if (name === 'password_confirmation') {
      body.delete(name)
      if (!raw) fieldErrors[name] = 'Повторіть пароль.'
      else if (raw !== body.get('password')) fieldErrors[name] = 'Паролі не збігаються.'
      continue
    }
    if (name === 'password') {
      if (raw.includes('\0')) fieldErrors[name] = 'Пароль не може містити нульовий символ.'
      else if (checkPassword(raw).some(check => !check.met)) fieldErrors[name] = passwordRulesError
      continue
    }

    const multiline = name === 'description'
    let value = sanitizeRegistrationText(raw, name)
    if (value === null) {
      fieldErrors[name] = 'Поле містить недопустимі керівні або невидимі символи.'
      continue
    }

    const length = [...value].length
    if (!value) {
      fieldErrors[name] = 'Заповніть це поле.'
    }
    else if (name === 'email') {
      if (value.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        fieldErrors[name] = 'Введіть коректний email.'
      }
      value = value.toLowerCase()
    }
    else if (nameFields.has(name)) {
      if (length < 2 || length > 255) fieldErrors[name] = 'Введіть від 2 до 255 символів.'
      else if (!validName(value, name.endsWith('_en'))) {
        fieldErrors[name] = name.endsWith('_en')
          ? `Введіть ім’я латиницею. ${namePunctuationError}`
          : `Введіть ім’я кирилицею. ${namePunctuationError}`
      }
    }
    else if (multiline && length > 2000) {
      fieldErrors[name] = 'Введіть не більше 2000 символів.'
    }
    else if (multiline && /[<>]/.test(value)) {
      fieldErrors[name] = 'Використовуйте звичайний текст без символів < і >.'
    }
    else if (name === 'start_date' && !isValidDate(value)) {
      fieldErrors[name] = 'Вкажіть дату від 1 січня 2000 року і не далі ніж на 366 днів уперед.'
    }
    else if (name === 'phone') {
      const digits = value.replace(/[ ()+-]/g, '')
      const normalized = !value.startsWith('+') && /^0\d{9}$/.test(digits) ? `38${digits}` : digits
      const invalidBrackets = /[()]/.test(value) && !/^[^()]*\([0-9]{1,5}\)[^()]*$/.test(value)
      if (value.length > 50 || invalidBrackets || !/^\+?[0-9 ()-]+$/.test(value) || !/^[1-9]\d{9,14}$/.test(normalized)) {
        fieldErrors[name] = phoneError
      }
      else {
        value = `+${normalized}`
      }
    }
    body.set(name, value)
  }

  for (const { key } of images) {
    const upload = uploads[key]
    if (upload.error) fieldErrors[key] = upload.error
    else if (upload.file) body.set(key, upload.file)
    else if (key === 'photo') fieldErrors[key] = 'Додайте портрет для профілю.'
  }
  return !Object.keys(fieldErrors).length
}

function fieldErrorMessage(name: FieldName, type: unknown) {
  if (type === 'missing' || type === 'required') return 'Заповніть це поле.'
  if (name === 'email') return 'Введіть коректний email.'
  if (name === 'password') return passwordRulesError
  if (name === 'phone') return phoneError
  if (name === 'start_date') return dateError
  if (name === 'photo' || name === 'avatar') {
    return type === 'image_too_large' ? 'Оберіть зображення розміром до 5 МіБ.' : photoError
  }
  if (type === 'string_too_short' || type === 'string_too_long') {
    if (nameFields.has(name)) return 'Введіть від 2 до 255 символів.'
    if (name === 'description') return 'Введіть від 1 до 2000 символів.'
  }
  if (nameFields.has(name)) return namePunctuationError
  if (name === 'description') return 'Введіть звичайний текст без недопустимих символів.'
  return 'Перевірте значення цього поля.'
}

function requestError(cause: unknown) {
  const failure = cause as { response?: Response, data?: { detail?: unknown } } | null
  switch (failure?.response?.status) {
    case 413:
    case 400:
    case 422: {
      const detail = failure.data?.detail
      if (Array.isArray(detail)) {
        for (const issue of detail) {
          const name = issue?.field ?? (Array.isArray(issue?.loc) ? issue.loc.at(-1) : undefined)
          if (isFieldName(name)) fieldErrors[name] = fieldErrorMessage(name, issue.type ?? issue.code)
        }
      }
      else if (typeof detail === 'string' && detail.startsWith('Use a valid JPEG')) {
        return 'Додайте справжнє фото JPEG, PNG або WebP до 25 мегапікселів без анімації.'
      }
      else if (typeof detail === 'string' && detail.startsWith('Password must')) {
        fieldErrors.password = passwordRulesError
      }
      return failure.response.status === 413
        ? 'Файли завеликі. Оберіть зображення меншого розміру та спробуйте ще раз.'
        : 'Перевірте дані заявки.'
    }
    default: return 'Не вдалося надіслати заявку. Спробуйте ще раз.'
  }
}

async function showError(message: string) {
  error.value = message
  await nextTick()
  errorSummary.value?.focus()
}

async function submit(event: SubmitEvent) {
  if (pending.value || isCoolingDown()) return
  error.value = ''
  const body = new FormData(event.currentTarget as HTMLFormElement)
  if (!validateRegistration(body)) {
    await showError('Виправте помилки у формі та надішліть заявку ще раз.')
    return
  }

  pending.value = true
  try {
    const result = await $fetch<{ status: 'email_verification_required', verification_id: string }>(registrationEndpoint, {
      baseURL: config.public.apiBase,
      method: 'POST',
      body,
      retry: 0,
    })
    if (result.status !== 'email_verification_required'
      || typeof result.verification_id !== 'string'
      || !/^[A-Za-z0-9_-]{1,128}$/.test(result.verification_id)) {
      throw new Error('Unexpected registration response')
    }
    delete values.password
    delete values.password_confirmation
    visiblePasswords.password = false
    visiblePasswords.password_confirmation = false
    verification.value = { id: result.verification_id, email: String(body.get('email')) }
    await nextTick()
    verificationHeading.value?.focus()
  }
  catch (cause) {
    if (!handleRateLimit(cause)) await showError(requestError(cause))
  }
  finally {
    pending.value = false
  }
}

function returnToForm() {
  verification.value = null
  verificationCode.value = ''
  verificationError.value = ''
  verificationNotice.value = ''
  verificationExpired.value = false
  error.value = ''
}

async function verifyEmail(action: 'confirm' | 'resend') {
  const current = verification.value
  const confirming = action === 'confirm'
  const rateLimit = confirming ? confirmRateLimit : resendRateLimit
  if (!current || verifying.value || verificationExpired.value || rateLimit.isCoolingDown()) return
  verificationError.value = ''
  verificationNotice.value = ''
  const code = verificationCode.value.trim()
  if (confirming && !/^\d{6}$/.test(code)) {
    verificationError.value = 'Введіть шестизначний код із листа.'
    return
  }

  verifying.value = action
  try {
    const result = await $fetch<{ status: 'pending' } | undefined>(
      `${registrationEndpoint}/email-verifications/${encodeURIComponent(current.id)}/${action}`,
      {
        baseURL: config.public.apiBase,
        method: 'POST',
        body: confirming ? { code } : undefined,
        retry: 0,
      },
    )
    if (!confirming) {
      verificationCode.value = ''
      verificationNotice.value = 'Новий код надіслано. Перевірте пошту.'
      return
    }
    if (result?.status !== 'pending') throw new Error('Unexpected verification response')

    returnToForm()
    for (const key of Object.keys(values)) delete values[key]
    description.value = ''
    images.forEach(({ key }) => clearFile(key))
    submitted.value = true
    await nextTick()
    confirmation.value?.focus()
  }
  catch (cause) {
    if (rateLimit.handleRateLimit(cause)) return
    const status = (cause as { response?: Response } | null)?.response?.status
    if (status === 410) {
      verificationExpired.value = true
      verificationError.value = 'Термін підтвердження минув. Поверніться до анкети та надішліть заявку ще раз.'
    }
    else if (confirming && (status === 404 || status === 422)) {
      verificationError.value = 'Код недійсний або прострочений. Перевірте його або запросіть новий.'
    }
    else {
      verificationError.value = confirming
        ? 'Не вдалося підтвердити email. Спробуйте ще раз.'
        : 'Не вдалося надіслати новий код. Спробуйте ще раз.'
    }
  }
  finally {
    verifying.value = null
  }
}
</script>

<template>
  <main class="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
    <NuxtLink to="/login" class="mb-4 inline-flex items-center gap-2 text-sm text-ui-secondary underline underline-offset-4">
      <ArrowLeftIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>Повернутися до входу</span>
    </NuxtLink>
    <BaseCard as="section" padding="lg" class="space-y-5">
      <div v-if="submitted" class="space-y-3">
        <h1 ref="confirmation" tabindex="-1" class="text-2xl font-semibold text-ui-primary">Заявку надіслано</h1>
        <p class="text-ui-secondary">
          Адміністратор має схвалити заявку. Після схвалення ви зможете увійти за підтвердженим email і створеним паролем.
        </p>
      </div>
      <template v-else-if="verification">
        <h1 ref="verificationHeading" tabindex="-1" class="text-2xl font-semibold text-ui-primary">Підтвердьте email</h1>
        <p class="break-words text-ui-secondary">
          Введіть шестизначний код із листа, надісланого на <strong>{{ verification.email }}</strong>.
        </p>
        <form method="post" class="grid gap-4" novalidate @submit.prevent="verifyEmail('confirm')">
          <BaseInput
            v-if="!verificationExpired"
            :model-value="verificationCode"
            name="verification_code"
            label="Код із листа"
            inputmode="numeric"
            autocomplete="one-time-code"
            :maxlength="6"
            :disabled="Boolean(verifying)"
            :error="verificationError"
            required
            @update:model-value="verificationCode = String($event ?? ''); verificationError = ''"
          />
          <p v-if="verificationExpired" class="ui-status-danger rounded-lg p-3 text-sm" role="alert">{{ verificationError }}</p>
          <p v-if="verificationNotice" role="status" class="text-sm text-ui-secondary">{{ verificationNotice }}</p>
          <p v-if="confirmRetrySeconds" class="ui-status-warning rounded-lg p-3 text-sm" role="status">
            Забагато спроб підтвердження. Спробуйте через {{ confirmRetrySeconds }} с.
          </p>
          <p v-if="resendRetrySeconds" class="ui-status-warning rounded-lg p-3 text-sm" role="status">
            Новий код можна запросити через {{ resendRetrySeconds }} с.
          </p>
          <BaseButton
            v-if="!verificationExpired"
            type="submit"
            variant="primary"
            size="lg"
            block
            :loading="verifying === 'confirm'"
            :disabled="Boolean(verifying) || confirmRetrySeconds > 0"
          >
            Підтвердити email
          </BaseButton>
          <div class="flex flex-wrap gap-2">
            <BaseButton
              v-if="!verificationExpired"
              type="button"
              variant="neutral"
              :loading="verifying === 'resend'"
              :disabled="Boolean(verifying) || resendRetrySeconds > 0"
              @click="verifyEmail('resend')"
            >
              Надіслати код повторно
            </BaseButton>
            <BaseButton type="button" variant="outline" :disabled="Boolean(verifying)" @click="returnToForm">
              Повернутися до анкети
            </BaseButton>
          </div>
        </form>
      </template>
      <template v-else>
        <h1 class="text-2xl font-semibold text-ui-primary sm:text-3xl">Реєстрація майстра</h1>
        <form method="post" enctype="multipart/form-data" autocomplete="off" novalidate @input="clearFieldError" @submit.prevent="submit">
          <p v-if="error" ref="errorSummary" role="alert" tabindex="-1" class="ui-status-danger mb-4 rounded-lg p-3 text-sm">{{ error }}</p>
          <fieldset :disabled="pending" class="grid min-w-0 gap-6">
            <BaseInput
              v-model="values.email"
              name="email"
              type="email"
              label="Email"
              placeholder="Наприклад, olena@example.com"
              :error="fieldErrors.email"
              hint="На цю адресу надійде код підтвердження. Після схвалення заявки ви зможете увійти за цим email."
              autocomplete="email"
              autocapitalize="none"
              spellcheck="false"
              required
            >
              <template #icon>
                <EnvelopeIcon class="h-4 w-4 shrink-0 text-ui-muted" aria-hidden="true" />
              </template>
            </BaseInput>

            <div class="grid gap-4 sm:grid-cols-2">
              <div
                v-for="field in fields"
                :key="field.name"
                class="relative grid min-w-0 content-start"
                @focusout="field.visibility === 'password' && closePasswordHelp($event)"
                @keydown.esc="field.visibility === 'password' && (passwordHelpOpen = false)"
              >
                <BasePhoneInput
                  v-if="field.name === 'phone'"
                  :model-value="String(values.phone ?? '')"
                  name="phone"
                  :label="field.label"
                  :error="fieldErrors.phone"
                  label-class="base-field space-y-1.5 text-sm"
                  label-content-class="inline-flex items-center gap-2"
                  icon-class="h-4 w-4 shrink-0 text-ui-muted"
                  input-class="base-control px-4 py-3 text-sm"
                  required
                  @update:model-value="values.phone = $event"
                />
                <BaseInput
                  v-else
                  :name="field.name"
                  :label="field.label"
                  v-model="values[field.name]"
                  :type="field.visibility && visiblePasswords[field.visibility] ? 'text' : field.type"
                  :class="{ 'pr-12': field.visibility }"
                  :error="fieldErrors[field.name as FieldName]"
                  :autocomplete="field.autocomplete"
                  :placeholder="field.placeholder"
                  :hint="field.hint"
                  :aria-describedby="field.name === 'password'
                    ? 'password-strength'
                    : field.name === 'password_confirmation' ? 'password-match-status' : undefined"
                  @focus="field.visibility === 'password' && (passwordHelpOpen = true)"
                  required
                >
                  <template #icon>
                    <component :is="field.icon" class="h-4 w-4 shrink-0 text-ui-muted" aria-hidden="true" />
                  </template>
                </BaseInput>
                <BaseButton
                  v-if="field.visibility"
                  type="button"
                  class="absolute right-0 top-[1.8125rem] flex h-11 w-11 items-center justify-center rounded-lg text-ui-muted hover:text-ui-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
                  :aria-controls="field.name"
                  :aria-label="visiblePasswords[field.visibility]
                    ? `Приховати ${field.visibility === 'password' ? 'пароль' : 'повторний пароль'}`
                    : `Показати ${field.visibility === 'password' ? 'пароль' : 'повторний пароль'}`"
                  @click="visiblePasswords[field.visibility] = !visiblePasswords[field.visibility]"
                >
                  <EyeSlashIcon v-if="visiblePasswords[field.visibility]" class="h-5 w-5" aria-hidden="true" />
                  <EyeIcon v-else class="h-5 w-5" aria-hidden="true" />
                </BaseButton>
                <div
                  v-if="field.visibility === 'password'"
                  class="relative mt-2 space-y-2"
                >
                  <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <p class="text-sm font-medium text-ui-primary">Надійність пароля</p>
                    <BaseButton
                      type="button"
                      variant="neutral"
                      size="sm"
                      :aria-expanded="passwordHelpOpen"
                      aria-controls="password-strength"
                      @click="passwordHelpOpen = !passwordHelpOpen"
                    >
                      <InformationCircleIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
                      Вимоги
                    </BaseButton>
                  </div>
                  <div class="flex items-center gap-3">
                    <span class="shrink-0 text-xs tabular-nums text-ui-secondary" aria-hidden="true">
                      {{ passwordProgress }} / {{ passwordChecks.length }}
                    </span>
                    <div
                      role="progressbar"
                      aria-label="Виконані вимоги до пароля"
                      :aria-valuenow="passwordProgress"
                      :aria-valuemin="0"
                      :aria-valuemax="passwordChecks.length"
                      class="flex flex-1 gap-1.5"
                    >
                      <span
                        v-for="segment in passwordChecks.length"
                        :key="segment"
                        class="h-1.5 flex-1 rounded-full motion-safe:transition-colors"
                        :class="segment > passwordProgress
                          ? 'bg-[var(--bo-border-strong)]'
                          : passwordProgress === passwordChecks.length
                            ? 'bg-[var(--bo-success)]'
                            : passwordProgress > 1 ? 'bg-[var(--bo-warning)]' : 'bg-[var(--bo-danger)]'"
                      />
                    </div>
                  </div>
                  <Transition name="password-match">
                    <div
                      v-show="passwordHelpOpen"
                      id="password-strength"
                      class="password-rules absolute inset-x-0 top-full z-10 mt-2 space-y-3 rounded-xl border border-ui p-3 text-sm shadow-xl"
                    >
                      <p class="text-ui-secondary">Використайте унікальну фразу з кількох слів.</p>
                      <ul class="space-y-2">
                        <li
                          v-for="check in passwordChecks"
                          :key="check.label"
                          :class="check.met ? 'text-[color:var(--bo-success-text)]' : 'text-[color:var(--bo-danger-text)]'"
                          class="flex items-start gap-2 motion-safe:transition-colors"
                        >
                          <component :is="check.met ? CheckCircleIcon : XMarkIcon" class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>
                            <span class="sr-only">{{ check.met ? 'Виконано: ' : 'Не виконано: ' }}</span>
                            {{ check.label }}
                          </span>
                        </li>
                      </ul>
                    </div>
                  </Transition>
                </div>
              </div>
              <div id="password-match-status" role="status" class="empty:hidden sm:col-start-2">
                <Transition name="password-match">
                  <p
                    v-if="values.password && values.password_confirmation && !fieldErrors.password_confirmation"
                    :key="passwordsMatch ? 'match' : 'mismatch'"
                    :class="passwordsMatch ? 'ui-status-success' : 'ui-status-danger'"
                    class="flex items-center gap-2 rounded-lg p-2 text-sm"
                  >
                    <CheckCircleIcon v-if="passwordsMatch" class="h-4 w-4 shrink-0" aria-hidden="true" />
                    {{ passwordsMatch ? 'Паролі збігаються.' : 'Паролі не збігаються.' }}
                  </p>
                </Transition>
              </div>
            </div>

            <BaseTextarea
              v-model="description"
              name="description"
              label="Про себе"
              placeholder="Наприклад, працюю барберкою 4 роки, спеціалізуюся на коротких стрижках."
              rows="3"
              :error="fieldErrors.description"
              required
            >
              <template #icon>
                <IdentificationIcon class="h-4 w-4 shrink-0 text-ui-muted" aria-hidden="true" />
              </template>
            </BaseTextarea>

            <section class="space-y-3" aria-labelledby="registration-photo-heading">
              <h2 id="registration-photo-heading" class="text-lg font-semibold text-ui-primary">Фото</h2>
              <p class="text-sm text-ui-secondary">
                Оберіть нейтральний фон і м’яке світло спереду. Формати JPEG, PNG і WebP, до 5 МіБ на файл.
              </p>
              <div class="grid gap-4 sm:grid-cols-2">
                <BaseCard v-for="image in images" :key="image.key" variant="subtle" padding="sm" class="min-w-0 space-y-3">
                  <h3 class="flex items-center gap-2 font-medium text-ui-primary">
                    <component :is="image.icon" class="h-4 w-4 shrink-0 text-ui-muted" aria-hidden="true" />
                    {{ image.label }}
                  </h3>
                  <figure class="space-y-2">
                    <div class="photo-example" :class="`photo-example--${image.key}`" aria-hidden="true">
                      <span class="example-shirt" />
                      <span class="example-head" />
                      <span class="example-frame" />
                    </div>
                    <figcaption class="text-sm text-ui-secondary">Приклад кадрування. {{ image.tip }}</figcaption>
                  </figure>
                  <img
                    v-if="uploads[image.key].url"
                    :src="uploads[image.key].url"
                    :alt="`Попередній перегляд — ${image.label}`"
                    class="max-h-52 max-w-full rounded-lg object-contain"
                  >
                  <p v-if="uploads[image.key].file" class="break-all text-sm text-ui-secondary">
                    {{ uploads[image.key].file?.name }}
                  </p>
                  <label class="inline-flex cursor-pointer">
                    <input
                      type="file"
                      :accept="mimeTypes.join(',')"
                      class="peer sr-only"
                      :aria-describedby="(fieldErrors[image.key] || uploads[image.key].error) ? `file-error-${image.key}` : undefined"
                      :aria-invalid="Boolean(fieldErrors[image.key] || uploads[image.key].error)"
                      @change="selectFile(image.key, $event)"
                    >
                    <span class="base-button base-button--neutral min-h-11 gap-2 px-4 text-sm peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-disabled:opacity-60">
                      <component :is="uploads[image.key].file ? ArrowPathIcon : ArrowUpTrayIcon" class="h-4 w-4 shrink-0" aria-hidden="true" />
                      {{ uploads[image.key].file ? 'Замінити файл' : 'Вибрати файл' }}
                      <span class="sr-only"> — {{ image.label }}</span>
                    </span>
                  </label>
                  <p v-if="fieldErrors[image.key] || uploads[image.key].error" :id="`file-error-${image.key}`" role="alert" class="ui-status-danger rounded-lg p-2 text-sm">
                    {{ fieldErrors[image.key] || uploads[image.key].error }}
                  </p>
                  <BaseButton v-if="uploads[image.key].file || (image.key === 'avatar' && uploads.avatar.error)" type="button" variant="neutral" @click="clearFile(image.key)">
                    <XMarkIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
                    Прибрати файл
                  </BaseButton>
                </BaseCard>
              </div>
            </section>

            <p v-if="retrySeconds" class="ui-status-warning rounded-lg p-3 text-sm" role="status">
              Забагато спроб реєстрації. Спробуйте ще раз через {{ retrySeconds }} с.
            </p>
            <BaseButton type="submit" :disabled="retrySeconds > 0" variant="primary" size="lg" block :loading="pending" loading-label="Надсилання…">
              <PaperAirplaneIcon class="h-5 w-5 shrink-0" aria-hidden="true" />
              Надіслати заявку
            </BaseButton>
          </fieldset>
        </form>
      </template>
    </BaseCard>
  </main>
</template>

<style scoped>
.password-rules {
  background: var(--bo-help-surface);
}


@media (prefers-reduced-motion: no-preference) {
  .password-match-enter-active {
    transition: opacity 160ms ease, transform 160ms ease;
  }

  .password-match-enter-from {
    opacity: 0;
    transform: translateY(-0.25rem);
  }
}

.photo-example {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  width: 8rem;
  aspect-ratio: 2 / 3;
  border-radius: .5rem;
  background: radial-gradient(at 35% 22%, #ece8de, #b9b0a2);
}

.photo-example--avatar {
  aspect-ratio: 1;
}

.example-head {
  position: absolute;
  inset: 19% 32% auto;
  height: 34%;
  border-radius: 46% 46% 45% 45%;
  background: linear-gradient(120deg, #dfb297, #b67e64);
  box-shadow: inset 0 .52rem #392f2a, 0 .65rem 0 -.25rem #ad735a;
}

.example-shirt {
  position: absolute;
  inset: 55% 9% -12%;
  border-radius: 46% 46% 0 0;
  background: linear-gradient(130deg, #4c5d62, #273638);
}

.photo-example--avatar .example-head {
  inset: 17% 28% auto;
  height: 52%;
}

.photo-example--avatar .example-shirt {
  inset: 70% 7% -30%;
}

.example-frame {
  position: absolute;
  inset: 7%;
  border: 1px dashed #fff;
  border-radius: .25rem;
  box-shadow: 0 0 0 1px #332b263d;
}
</style>
