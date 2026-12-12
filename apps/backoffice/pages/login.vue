<script setup lang="ts">
import {
  EnvelopeIcon,
  EyeIcon,
  EyeSlashIcon,
  LockClosedIcon,
  MoonIcon,
  SunIcon,
  ArrowRightOnRectangleIcon,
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
  <main class="login-page">
    <BaseButton
      type="button"
      variant="neutral"
      class="login-theme-toggle"
      :aria-label="themeToggleLabel"
      :title="themeToggleLabel"
      @click="toggleTheme"
    >
      <MoonIcon v-if="isLightTheme" class="h-5 w-5" aria-hidden="true" />
      <SunIcon v-else class="h-5 w-5" aria-hidden="true" />
    </BaseButton>

    <BaseCard
      as="section"
      variant="surface"
      padding="none"
      class="login-card"
      aria-labelledby="login-title"
    >
      <div class="login-brand" :class="{ 'lg-on-light': isLightTheme }">
        <div class="login-brand-mark lg-surface">
          <img :src="logoScUrl" :class="{ invert: !isLightTheme }" alt="" width="1539" height="1170">
        </div>
        <div class="login-brand-name">
          <span class="text-lg font-semibold leading-tight">Soul Cuts</span>
          <span class="text-sm text-ui-secondary">Backoffice</span>
        </div>
      </div>

      <div class="login-content">
        <h1 id="login-title" class="login-title font-semibold tracking-tight">{{ stage === 'credentials' ? 'Вхід до кабінету' : stage === 'totp_code' ? 'Підтвердіть вхід' : stage === 'totp_email_reset' ? 'Відновіть доступ до 2FA' : 'Налаштуйте Google Authenticator' }}</h1>

        <form method="post" class="flex min-w-0 flex-col gap-4" @submit.prevent="submit">
          <p v-if="stage !== 'credentials'" class="max-w-sm text-sm text-ui-secondary text-center break-words">
            {{ stage === 'totp_code' ? `Введіть код із застосунку для ${form.email}. Адміністратори також можуть увійти за резервним кодом.` : stage === 'totp_email_reset' ? `Введіть восьмизначний код із листа для ${form.email}.` : 'Додайте обліковий запис Soul Cuts у Google Authenticator за ключем нижче.' }}
          </p>
          <p v-if="auth.sessionStatus === 'offline'" class="ui-status-warning rounded-lg p-3 text-sm" role="status">
            Не вдалося перевірити сесію. Перевірте з’єднання й спробуйте ще раз.
          </p>
          <template v-if="stage === 'credentials'">
            <BaseInput
              id="login-email"
              v-model="form.email"
              label="Email"
              name="email"
              type="email"
              :disabled="pending"
              placeholder="Введіть email"
              autocomplete="username"
              required
            >
              <template #icon>
                <EnvelopeIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
              </template>
            </BaseInput>
            <div class="relative">
              <BaseInput
                id="login-password"
                v-model="form.password"
                label="Пароль"
                name="password"
                :type="passwordVisible ? 'text' : 'password'"
                :disabled="pending"
                placeholder="Введіть пароль"
                autocomplete="current-password"
                input-class="base-control pl-4 pr-12 py-3 text-sm"
                required
              >
                <template #icon>
                  <LockClosedIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
                </template>
              </BaseInput>
              <BaseButton
                type="button"
                variant="icon"
                class="login-password-toggle"
                :aria-label="passwordVisible ? 'Приховати пароль' : 'Показати пароль'"
                :title="passwordVisible ? 'Приховати пароль' : 'Показати пароль'"
                :disabled="pending"
                aria-controls="login-password"
                @click="passwordVisible = !passwordVisible"
              >
                <EyeSlashIcon v-if="passwordVisible" class="h-5 w-5" aria-hidden="true" />
                <EyeIcon v-else class="h-5 w-5" aria-hidden="true" />
              </BaseButton>
            </div>

          </template>
          <div v-if="stage === 'totp_setup' && !recoveryCodes.length" class="space-y-2">
            <label for="totp-setup-key" class="text-sm font-medium text-ui-secondary">Ключ налаштування</label>
            <div class="flex gap-2">
              <BaseInput
                id="totp-setup-key"
                :model-value="setupSecret"
                readonly
                input-class="base-control px-4 py-3 font-mono text-sm tracking-wider"
                class="min-w-0 flex-1"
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
            <label for="login-totp-code" class="text-sm font-medium text-ui-secondary">{{ stage === 'totp_email_reset' ? 'Код із листа' : stage === 'totp_setup' ? 'Шестизначний код' : 'Код застосунку або резервний код' }}</label>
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
              class="w-full"
            />
          </div>
          <p v-if="retrySeconds" class="ui-status-warning rounded-lg p-3 text-sm" role="status">
            Забагато спроб входу. Спробуйте ще раз через {{ retrySeconds }} с.
          </p>
          <BaseButton
            v-if="!recoveryCodes.length"
            type="submit"
            :aria-label="stage === 'credentials' ? 'Увійти в backoffice' : undefined"
            :disabled="pending || retrySeconds > 0"
            variant="primary"
            size="lg"
            block
            :loading="pending"
            :loading-label="stage === 'credentials' ? 'Вхід...' : 'Перевірка...'"
          >
            {{ stage === 'credentials' ? 'Увійти' : stage === 'totp_code' ? 'Підтвердити код' : stage === 'totp_email_reset' ? 'Відновити доступ' : 'Увімкнути 2FA та увійти' }}
            <ArrowRightOnRectangleIcon v-if="stage === 'credentials'" class="h-5 w-5 shrink-0" aria-hidden="true" />
          </BaseButton>
          <div v-if="stage === 'credentials' && !recoveryCodes.length" class="login-register flex flex-wrap items-baseline gap-x-2 gap-y-1 border-t border-ui text-sm">
            <span class="text-ui-secondary">Новий майстер?</span>
            <NuxtLink to="/register" class="font-semibold text-ui-accent underline underline-offset-4">
              Створити акаунт
            </NuxtLink>
          </div>
          <BaseButton
            v-if="stage === 'totp_code' && !recoveryCodes.length"
            type="button"
            class="w-full rounded-full px-4 py-2 text-sm text-ui-secondary underline-offset-4 hover:text-ui-primary hover:underline"
            :disabled="pending"
            @click="requestTotpResetEmail"
          >
            Немає доступу до застосунку? Надіслати код на email
          </BaseButton>
          <BaseButton
            v-if="stage !== 'credentials' && !recoveryCodes.length"
            type="button"
            class="w-full rounded-full px-4 py-2 text-sm text-ui-secondary underline-offset-4 hover:text-ui-primary hover:underline"
            :disabled="pending"
            @click="restartLogin"
          >
            Повернутися до входу
          </BaseButton>
          <section v-if="recoveryCodes.length" class="space-y-4 rounded-2xl border border-amber-300/30 bg-amber-500/10 p-4 text-left text-ui-primary" aria-labelledby="recovery-codes-title">
            <div>
              <h2 id="recovery-codes-title" class="font-semibold">Збережіть резервні коди</h2>
              <p class="mt-1 text-sm text-ui-secondary">Кожен код діє один раз. Після закриття цього вікна показати їх знову не можна.</p>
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
      </div>
    </BaseCard>
  </main>
</template>

<style>
@import '@hwyuanzi/liquid-glass-ui/css';
</style>

<style scoped>
.login-page {
  display: grid;
  min-height: 100svh;
  place-items: center;
  padding: 4.5rem 1rem 2rem;
  background:
    radial-gradient(ellipse at 15% 5%, color-mix(in srgb, var(--bo-accent) 13%, transparent), transparent 62%),
    radial-gradient(ellipse at 95% 95%, color-mix(in srgb, var(--bo-accent) 8%, transparent), transparent 58%),
    var(--bo-page);
}

.login-page .login-theme-toggle {
  position: absolute;
  top: 1rem;
  right: 1rem;
  width: 2.75rem;
  height: 2.75rem;
  padding: 0;
}

.login-card {
  display: grid;
  width: 100%;
  max-width: 30rem;
  overflow: hidden;
}

.login-brand {
  position: relative;
  isolation: isolate;
  display: flex;
  min-height: 9rem;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  text-align: center;
  padding: 1.25rem;
  overflow: hidden;
  border-bottom: 1px solid var(--bo-border);
}

.login-brand::before {
  position: absolute;
  z-index: -1;
  top: 50%;
  right: 50%;
  width: 25rem;
  aspect-ratio: 1;
  transform: translate(50%, -50%);
  mask-image: linear-gradient(to right, transparent, currentColor 22% 78%, transparent);
  border-radius: 50%;
  background: repeating-radial-gradient(circle, transparent 0 9px, var(--bo-border) 9px 10px);
  content: '';
}

@media (prefers-reduced-motion: no-preference) {
  .login-brand::before {
    animation: login-rings 6.087s ease-in-out infinite alternate;
  }
}

@keyframes login-rings {
  to {
    transform: translate(50%, -50%) scale(1.07);
    opacity: 0.72;
  }
}

.login-brand-mark {
  --lg-radius: 0.875rem;
  display: grid;
  width: 4.25rem;
  aspect-ratio: 1;
  flex-shrink: 0;
  place-items: center;
  padding: 0.4rem;
}

@media (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active) {
  .login-brand-mark {
    background: var(--bo-surface);
    border-color: var(--bo-border-strong);
    box-shadow: none;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}

.login-brand-mark img {
  display: block;
  width: 100%;
  height: auto;
}

.login-brand-name,
.login-content {
  display: flex;
  flex-direction: column;
}

.login-content {
  min-width: 0;
  gap: 1.25rem;
  padding: 1.25rem;
}

.login-title {
  font-size: clamp(1.5rem, 4vw, 2.125rem);
  line-height: 1.15;
  text-align: center;
}

.login-page .login-password-toggle {
  position: absolute;
  right: 0.375rem;
  bottom: 0.375rem;
}

.login-register {
  justify-content: center;
  padding-top: 1rem;
}

@media (min-width: 640px) {
  .login-page {
    padding-inline: 1.5rem;
  }

  .login-content {
    gap: 1.5rem;
    padding: 2rem;
  }
}
</style>
