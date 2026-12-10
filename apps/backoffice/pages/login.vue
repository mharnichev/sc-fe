<script setup lang="ts">
import {
  EnvelopeIcon,
  EyeIcon,
  EyeSlashIcon,
  LockClosedIcon,
  MoonIcon,
  SunIcon,
  UserPlusIcon,
} from '@heroicons/vue/24/outline'
import logoScUrl from '@/assets/svg/logo_sc.svg?url'
import { safeInternalRedirectPath } from '~/utils/safeRedirect'

definePageMeta({ layout: false })

const auth = useAuthStore()
const route = useRoute()
const { isLightTheme, themeToggleLabel, toggleTheme } = useBackofficeTheme()
const toast = useBaseToastNotification()
const form = reactive({ email: '', password: '', totpCode: '' })
const pending = ref(false)
const { handleRateLimit, retrySeconds, isCoolingDown } = useAuthRetryAfter()
const passwordVisible = ref(false)
const stage = ref<'credentials' | 'totp_code' | 'totp_setup' | 'totp_email_reset'>('credentials')
const setupSecret = ref('')
const recoveryCodes = ref<string[]>([])
const loginRedirectPath = computed(() => safeInternalRedirectPath(route.query.redirect))

onMounted(async () => {
  if (route.query.mfa_setup !== 'required') return
  pending.value = true
  try {
    const setup = await useBackofficeApi().beginSessionTotpSetup()
    setupSecret.value = setup.secret
    stage.value = 'totp_setup'
    toast.success('Старий ключ скинуто. Підключіть новий Authenticator, щоб продовжити.')
  } catch {
    toast.error('Сеанс відновлення сплив. Увійдіть ще раз, щоб налаштувати Authenticator.')
    const query = { ...route.query }
    delete query.mfa_setup
    await useRouter().replace({ path: route.path, query })
  } finally {
    pending.value = false
  }
})

const submit = async () => {
  if (pending.value || recoveryCodes.value.length || isCoolingDown()) return
  pending.value = true
  try {
    const result = stage.value === 'credentials'
      ? await auth.login(form.email.trim().normalize('NFC'), form.password)
      : stage.value === 'totp_code'
        ? await auth.verifyTotp(form.totpCode)
        : stage.value === 'totp_email_reset'
          ? await auth.confirmTotpResetEmail(form.totpCode)
          : await auth.confirmTotpSetup(form.totpCode)
    if (result.nextStep === 'totp_code') {
      stage.value = 'totp_code'
      form.password = ''
      form.totpCode = ''
      return
    }
    if (result.nextStep === 'totp_setup') {
      stage.value = 'totp_setup'
      setupSecret.value = result.setupSecret ?? ''
      form.password = ''
      form.totpCode = ''
      return
    }
    if (result.recoveryCodes?.length) {
      recoveryCodes.value = result.recoveryCodes
      return
    }
    await navigateTo(loginRedirectPath.value)
  } catch (cause: unknown) {
    if (handleRateLimit(cause)) return
    const message = stage.value !== 'credentials'
      ? 'Код неправильний або перевірка входу спливла. Поверніться до входу та повторіть спробу.'
      : typeof cause === 'object' && cause && 'data' in cause && typeof cause.data === 'object' && cause.data && 'detail' in cause.data
        ? String(cause.data.detail)
        : typeof cause === 'object' && cause && 'name' in cause && ['SessionTransitionLockUnavailableError', 'SessionTransitionLockTimeoutError'].includes(String(cause.name)) && 'message' in cause
          ? String(cause.message)
          : (navigator.onLine ? 'Не вдалося увійти. Перевірте дані та з’єднання.' : 'Немає з’єднання. Підключіться до інтернету й спробуйте ще раз.')
    toast.error(message)
  } finally {
    pending.value = false
  }
}

const requestTotpResetEmail = async () => {
  if (pending.value) return
  pending.value = true
  try {
    await auth.requestTotpResetEmail()
    stage.value = 'totp_email_reset'
    form.totpCode = ''
    toast.success('Якщо надсилання пошти налаштовано, код уже надіслано.')
  } catch (cause: unknown) {
    const detail = typeof cause === 'object' && cause && 'data' in cause && typeof cause.data === 'object' && cause.data && 'detail' in cause.data
      ? String(cause.data.detail)
      : 'Не вдалося надіслати код. Перевірте налаштування пошти або спробуйте пізніше.'
    toast.error(detail)
  } finally {
    pending.value = false
  }
}

const restartLogin = () => {
  stage.value = 'credentials'
  setupSecret.value = ''
  recoveryCodes.value = []
  form.password = ''
  form.totpCode = ''
}

const copyRecoveryCodes = async () => {
  try {
    await navigator.clipboard.writeText(recoveryCodes.value.join('\n'))
    toast.success('Резервні коди скопійовано')
  } catch {
    toast.error('Не вдалося скопіювати коди. Збережіть їх вручну.')
  }
}

const continueAfterRecoveryCodes = () => navigateTo(loginRedirectPath.value)

const copySetupSecret = async () => {
  try {
    await navigator.clipboard.writeText(setupSecret.value)
    toast.success('Ключ скопійовано')
  } catch {
    toast.error('Не вдалося скопіювати ключ')
  }
}
</script>

<template>
  <div class="backoffice-login flex min-h-screen flex-col items-center justify-center px-6">
    <BaseButton
      type="button"
      class="theme-toggle-button fixed right-4 top-4 inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white shadow-lg backdrop-blur-2xl transition hover:bg-white/15"
      :aria-label="themeToggleLabel"
      :title="themeToggleLabel"
      @click="toggleTheme"
    >
      <MoonIcon v-if="isLightTheme" class="h-5 w-5" aria-hidden="true" />
      <SunIcon v-else class="h-5 w-5" aria-hidden="true" />
    </BaseButton>
    <section class="flex w-full max-w-md items-center justify-center">
      <form
        method="post"
        class="liquid-glass w-full space-y-5 rounded-[1.75rem] p-5 shadow-2xl md:p-8"
        @submit.prevent="submit"
      >
        <div class="flex max-w-xl flex-col items-center justify-center space-y-6 text-center text-white">
          <img
            :src="logoScUrl"
            alt="Soul Cuts logo"
            width="120"
            height="120"
            class="h-24 w-24 rounded-2xl border border-white/10 bg-white/90 object-contain p-3"
          >
          <h3 class="text-xl font-semibold text-white md:text-3xl">
            {{ stage === 'credentials' ? 'Ласкаво просимо до адмін-панелі Soul Cuts' : stage === 'totp_code' ? 'Підтвердіть вхід' : stage === 'totp_email_reset' ? 'Відновіть доступ до 2FA' : 'Налаштуйте Google Authenticator' }}
          </h3>
          <p v-if="stage !== 'credentials'" class="max-w-sm text-sm text-white/65">
            {{ stage === 'totp_code' ? `Введіть код із застосунку для ${form.email}. Адміністратори також можуть увійти за резервним кодом.` : stage === 'totp_email_reset' ? `Введіть восьмизначний код із листа для ${form.email}.` : 'Додайте обліковий запис Soul Cuts у Google Authenticator за ключем нижче.' }}
          </p>
        </div>
        <p v-if="auth.sessionStatus === 'offline'" class="rounded-xl bg-amber-100/10 px-4 py-3 text-sm text-amber-100" role="status">
          Не вдалося перевірити сесію. Перевірте з’єднання й спробуйте ще раз.
        </p>
        <div v-if="stage === 'credentials'" class="space-y-2">
          <label for="login-email" class="text-sm font-medium text-white/68">Email</label>
          <div class="relative">
            <EnvelopeIcon class="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-white/50" aria-hidden="true" />
            <BaseInput
              id="login-email"
              v-model="form.email"
              :disabled="pending"
              placeholder="Введіть email"
              autocomplete="username"
              input-class="base-control pl-12 pr-4 py-3 text-sm"
              class="w-full rounded-2xl border border-white/10 bg-white/[0.065] text-white outline-none transition placeholder:text-white/35 focus:border-white/30"
            />
          </div>
        </div>
        <div v-if="stage === 'credentials'" class="space-y-2">
          <label for="login-password" class="text-sm font-medium text-white/68">Пароль</label>
          <div class="relative">
            <LockClosedIcon class="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-white/50" aria-hidden="true" />
            <BaseInput
              id="login-password"
              v-model="form.password"
              :disabled="pending"
              :type="passwordVisible ? 'text' : 'password'"
              placeholder="Введіть пароль"
              autocomplete="current-password"
              input-class="base-control pl-12 pr-12 py-3 text-sm"
              class="w-full rounded-2xl border border-white/10 bg-white/[0.065] text-white outline-none transition placeholder:text-white/35 focus:border-white/30"
            />
            <BaseButton
              type="button"
              class="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-2xl text-white/50 transition hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
              :aria-label="passwordVisible ? 'Приховати пароль' : 'Показати пароль'"
              :title="passwordVisible ? 'Приховати пароль' : 'Показати пароль'"
              aria-controls="login-password"
              :disabled="pending"
              @click="passwordVisible = !passwordVisible"
            >
              <EyeSlashIcon v-if="passwordVisible" class="h-5 w-5" aria-hidden="true" />
              <EyeIcon v-else class="h-5 w-5" aria-hidden="true" />
            </BaseButton>
          </div>
        </div>
        <div v-if="stage === 'totp_setup' && !recoveryCodes.length" class="space-y-2">
          <label for="totp-setup-key" class="text-sm font-medium text-white/68">Ключ налаштування</label>
          <div class="flex gap-2">
            <BaseInput
              id="totp-setup-key"
              :model-value="setupSecret"
              readonly
              input-class="base-control px-4 py-3 font-mono text-sm tracking-wider"
              class="min-w-0 flex-1 rounded-2xl border border-white/10 bg-white/[0.065] text-white"
            />
            <BaseButton
              type="button"
              class="h-11 shrink-0 rounded-2xl border border-white/15 px-4 text-sm text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
              @click="copySetupSecret"
            >
              Копіювати
            </BaseButton>
          </div>
        </div>
        <div v-if="(stage === 'totp_code' || stage === 'totp_email_reset' || stage === 'totp_setup') && !recoveryCodes.length" class="space-y-2">
          <label for="login-totp-code" class="text-sm font-medium text-white/68">{{ stage === 'totp_email_reset' ? 'Код із листа' : stage === 'totp_setup' ? 'Шестизначний код' : 'Код застосунку або резервний код' }}</label>
          <BaseInput
            id="login-totp-code"
            v-model="form.totpCode"
            type="text"
            :inputmode="stage === 'totp_email_reset' || stage === 'totp_setup' ? 'numeric' : 'text'"
            autocomplete="one-time-code"
            :maxlength="stage === 'totp_email_reset' ? 8 : stage === 'totp_setup' ? 6 : 19"
            :pattern="stage === 'totp_email_reset' ? '[0-9]{8}' : stage === 'totp_setup' ? '[0-9]{6}' : '[0-9]{6}|[A-Fa-f0-9]{4}(-[A-Fa-f0-9]{4}){3}'"
            :disabled="pending"
            :placeholder="stage === 'totp_email_reset' ? '00000000' : stage === 'totp_setup' ? '000000' : '000000 або XXXX-XXXX-XXXX-XXXX'"
            input-class="base-control px-4 py-3 text-center font-mono text-lg tracking-[0.5em]"
            class="w-full rounded-2xl border border-white/10 bg-white/[0.065] text-white outline-none transition placeholder:text-white/35 focus:border-white/30"
          />
        </div>
        <p v-if="retrySeconds" class="ui-status-warning rounded-lg p-3 text-sm" role="status">
          Забагато спроб входу. Спробуйте ще раз через {{ retrySeconds }} с.
        </p>
        <BaseButton
          v-if="!recoveryCodes.length"
          type="submit"
          :disabled="pending || retrySeconds > 0"
          variant="primary"
          size="lg"
          block
          :loading="pending"
          :loading-label="stage === 'credentials' ? 'Вхід...' : 'Перевірка...'"
          class="primary-login-button inline-flex h-12 items-center justify-center w-full rounded-full border border-white/12 bg-white px-5 py-3 text-sm font-medium text-black transition hover:bg-white/88 disabled:opacity-60"
        >
          {{ stage === 'credentials' ? 'Увійти в backoffice' : stage === 'totp_code' ? 'Підтвердити код' : stage === 'totp_email_reset' ? 'Відновити доступ' : 'Увімкнути 2FA та увійти' }}
        </BaseButton>
        <NuxtLink
          v-if="stage === 'credentials' && !recoveryCodes.length"
          to="/register"
          class="base-button base-button--outline min-h-11 w-full gap-2 px-5 py-3 text-center text-sm"
        >
          <UserPlusIcon class="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>Новий майстре? Зареєструватися</span>
        </NuxtLink>
        <BaseButton
          v-if="stage === 'totp_code' && !recoveryCodes.length"
          type="button"
          class="w-full rounded-full px-4 py-2 text-sm text-white/65 underline-offset-4 hover:text-white hover:underline"
          :disabled="pending"
          @click="requestTotpResetEmail"
        >
          Немає доступу до застосунку? Надіслати код на email
        </BaseButton>
        <BaseButton
          v-if="stage !== 'credentials' && !recoveryCodes.length"
          type="button"
          class="w-full rounded-full px-4 py-2 text-sm text-white/65 underline-offset-4 hover:text-white hover:underline"
          :disabled="pending"
          @click="restartLogin"
        >
          Повернутися до входу
        </BaseButton>
        <section v-if="recoveryCodes.length" class="space-y-4 rounded-2xl border border-amber-300/30 bg-amber-500/10 p-4 text-left text-white" aria-labelledby="recovery-codes-title">
          <div>
            <h2 id="recovery-codes-title" class="font-semibold">Збережіть резервні коди</h2>
            <p class="mt-1 text-sm text-white/70">Кожен код діє один раз. Після закриття цього вікна показати їх знову не можна.</p>
          </div>
          <ol class="grid gap-2 font-mono text-sm sm:grid-cols-2">
            <li v-for="code in recoveryCodes" :key="code" class="rounded-lg bg-black/20 px-3 py-2">{{ code }}</li>
          </ol>
          <div class="flex flex-wrap gap-2">
            <BaseButton type="button" class="min-h-11 rounded-xl px-4" variant="secondary" @click="copyRecoveryCodes">Скопіювати коди</BaseButton>
            <BaseButton type="button" class="min-h-11 rounded-xl px-4" @click="continueAfterRecoveryCodes">Я зберіг коди</BaseButton>
          </div>
        </section>
      <div class="flex justify-center"><AppInstallHelp /></div>
      </form>
    </section>
  </div>
</template>
