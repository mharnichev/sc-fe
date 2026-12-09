<script setup lang="ts">
import type { AdminAuthenticatedSessionResponse } from '~/types/sessionRenewal'

const api = useBackofficeApi()
const auth = useAuthStore()
const toast = useBaseToastNotification()
const { apiErrorMessage } = useBookingFormatting()
const setupSecret = ref('')
const setupCode = ref('')
const disableCode = ref('')
const recoveryCode = ref('')
const resetEmailCode = ref('')
const resetEmailSent = ref(false)
const recoveryCodes = ref<string[]>([])
const busyAction = ref<'setup' | 'enable' | 'disable' | 'recovery' | 'email' | null>(null)

const isMaster = computed(() => auth.user?.role === 'barber')
const mustUseTotp = computed(() => Boolean(auth.user?.totp_required || auth.user?.totp_reenrollment_required))
const canManageRecoveryCodes = computed(() => Boolean(auth.user?.totp_enabled && !isMaster.value))

const beginSetup = async () => {
  if (busyAction.value) return
  busyAction.value = 'setup'
  try {
    const setup = await api.beginOwnTotpSetup()
    setupSecret.value = setup.secret
  } catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося підготувати Google Authenticator.'))
  } finally {
    busyAction.value = null
  }
}

const acceptSession = async (result: AdminAuthenticatedSessionResponse) => {
  const updated = await auth.applySecuritySession(result)
  if (updated.recoveryCodes?.length) recoveryCodes.value = updated.recoveryCodes
}

const confirmSetup = async () => {
  if (!setupCode.value || busyAction.value) return
  busyAction.value = 'enable'
  try {
    const result = await api.confirmOwnTotpSetup(setupCode.value)
    if (result.next_step !== 'authenticated') throw new Error('Unexpected two-factor response')
    await acceptSession(result)
    setupSecret.value = ''
    setupCode.value = ''
    toast.success('Google Authenticator підключено.')
  } catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося ввімкнути двофакторну перевірку.'))
  } finally {
    busyAction.value = null
  }
}

const disableTotp = async () => {
  if (!disableCode.value || busyAction.value) return
  busyAction.value = 'disable'
  try {
    const result = await api.disableOwnTotp(disableCode.value)
    if (result.next_step !== 'authenticated') throw new Error('Unexpected two-factor response')
    await acceptSession(result)
    disableCode.value = ''
    toast.success('Google Authenticator вимкнено.')
  } catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося вимкнути двофакторну перевірку.'))
  } finally {
    busyAction.value = null
  }
}

const regenerateRecoveryCodes = async () => {
  if (!recoveryCode.value || busyAction.value) return
  busyAction.value = 'recovery'
  try {
    const result = await api.regenerateOwnRecoveryCodes(recoveryCode.value)
    if (result.next_step !== 'authenticated') throw new Error('Unexpected two-factor response')
    await acceptSession(result)
    recoveryCode.value = ''
    toast.success('Резервні коди оновлено. Старі коди більше не працюють.')
  } catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося оновити резервні коди.'))
  } finally {
    busyAction.value = null
  }
}

const sendTotpResetEmail = async () => {
  if (busyAction.value) return
  busyAction.value = 'email'
  try {
    await api.requestOwnTotpResetEmail()
    resetEmailSent.value = true
    resetEmailCode.value = ''
    toast.success('Якщо надсилання пошти налаштовано, код уже надіслано.')
  } catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося надіслати код для відновлення.'))
  } finally {
    busyAction.value = null
  }
}

const confirmTotpResetEmail = async () => {
  if (!resetEmailCode.value || busyAction.value) return
  busyAction.value = 'email'
  try {
    const result = await api.confirmOwnTotpResetEmail(resetEmailCode.value)
    resetEmailCode.value = ''
    resetEmailSent.value = false
    if (result.next_step === 'totp_setup') {
      await auth.clearSessionForMfaSetup()
      await navigateTo({ path: '/login', query: { mfa_setup: 'required' } })
      return
    }
    await auth.applySecuritySession(result)
    toast.success('Google Authenticator скинуто.')
  } catch (cause) {
    toast.error(apiErrorMessage(cause, 'Код неправильний або сплив.'))
  } finally {
    busyAction.value = null
  }
}

const copySetupSecret = async () => {
  try {
    await navigator.clipboard.writeText(setupSecret.value)
    toast.success('Ключ скопійовано.')
  } catch {
    toast.error('Не вдалося скопіювати ключ.')
  }
}

const copyRecoveryCodes = async () => {
  try {
    await navigator.clipboard.writeText(recoveryCodes.value.join('\n'))
    toast.success('Резервні коди скопійовано.')
  } catch {
    toast.error('Не вдалося скопіювати коди. Збережіть їх вручну.')
  }
}

const dismissRecoveryCodes = () => {
  recoveryCodes.value = []
}
</script>

<template>
  <div class="mx-auto max-w-3xl space-y-5">
    <header>
      <h1 class="text-2xl font-semibold text-ui-primary">Безпека облікового запису</h1>
      <p class="mt-1 text-sm text-ui-secondary">Налаштуйте вхід через Google Authenticator. Зміни завершать інші активні сеанси.</p>
    </header>

    <BaseCard padding="md" class="space-y-4">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="text-lg font-semibold text-ui-primary">Двофакторна перевірка</h2>
          <p class="mt-1 text-sm text-ui-secondary">
            {{ auth.user?.totp_enabled ? 'Увімкнено: під час кожного входу потрібен код із застосунку.' : auth.user?.totp_required ? 'Адміністратор вимагає налаштувати 2FA під час наступного входу.' : auth.user?.totp_reenrollment_required ? 'Після скидання потрібно налаштувати 2FA знову.' : 'Вимкнено. За замовчуванням 2FA не вимагається.' }}
          </p>
        </div>
        <span class="rounded-full border border-ui px-3 py-1 text-sm text-ui-secondary">{{ auth.user?.totp_enabled ? 'Увімкнено' : 'Вимкнено' }}</span>
      </div>

      <template v-if="!auth.user?.totp_enabled">
        <BaseButton v-if="!setupSecret" type="button" class="min-h-11 rounded-xl px-4" :loading="busyAction === 'setup'" loading-label="Підготовка..." @click="beginSetup">
          Налаштувати Google Authenticator
        </BaseButton>
        <form v-else class="space-y-4 border-t border-ui pt-4" @submit.prevent="confirmSetup">
          <p class="text-sm text-ui-secondary">Додайте цей ключ в Google Authenticator або сумісний застосунок, а потім підтвердіть код.</p>
          <div class="flex flex-wrap gap-2">
            <BaseInput :model-value="setupSecret" readonly aria-label="Ключ налаштування Google Authenticator" class="min-w-0 flex-1 font-mono" />
            <BaseButton type="button" variant="secondary" class="min-h-11 rounded-xl px-4" @click="copySetupSecret">Копіювати</BaseButton>
          </div>
          <label class="block space-y-1 text-sm text-ui-secondary" for="totp-enable-code">
            <span>Шестизначний код</span>
            <BaseInput id="totp-enable-code" v-model="setupCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required placeholder="000000" />
          </label>
          <BaseButton type="submit" class="min-h-11 rounded-xl px-4" :loading="busyAction === 'enable'" loading-label="Перевірка...">Увімкнути 2FA</BaseButton>
        </form>
      </template>

      <form v-else-if="!mustUseTotp" class="space-y-3 border-t border-ui pt-4" @submit.prevent="disableTotp">
        <p class="text-sm text-ui-secondary">Щоб вимкнути 2FA, підтвердіть дію кодом із застосунку. Після цього наступний вхід буде без коду.</p>
        <div class="flex flex-wrap gap-2">
          <BaseInput v-model="disableCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required placeholder="Код із застосунку" aria-label="Код для вимкнення 2FA" />
          <BaseButton type="submit" variant="secondary" class="min-h-11 rounded-xl px-4" :loading="busyAction === 'disable'" loading-label="Вимкнення...">Вимкнути 2FA</BaseButton>
        </div>
      </form>
      <p v-else class="border-t border-ui pt-4 text-sm text-ui-secondary">Для цього адміністратора 2FA встановлена як обов’язкова. Зверніться до адміністратора з відповідним дозволом.</p>
      <div v-if="auth.user?.totp_enabled" class="border-t border-ui pt-4">
        <p class="text-sm text-ui-secondary">Якщо втратили доступ до застосунку, надішліть код відновлення на email облікового запису.</p>
        <BaseButton v-if="!resetEmailSent" type="button" variant="secondary" class="mt-3 min-h-11 rounded-xl px-4" :loading="busyAction === 'email'" loading-label="Надсилання..." @click="sendTotpResetEmail">
          Відновити через email
        </BaseButton>
        <form v-else class="mt-3 flex flex-wrap gap-2" @submit.prevent="confirmTotpResetEmail">
          <BaseInput v-model="resetEmailCode" inputmode="numeric" autocomplete="one-time-code" maxlength="8" pattern="[0-9]{8}" required placeholder="Восьмизначний код" aria-label="Код відновлення з email" />
          <BaseButton type="submit" class="min-h-11 rounded-xl px-4" :loading="busyAction === 'email'" loading-label="Відновлення...">Скинути й відновити 2FA</BaseButton>
        </form>
      </div>
    </BaseCard>

    <BaseCard v-if="canManageRecoveryCodes" padding="md" class="space-y-4">
      <div>
        <h2 class="text-lg font-semibold text-ui-primary">Резервні коди</h2>
        <p class="mt-1 text-sm text-ui-secondary">Адміністраторам доступні одноразові коди для входу, якщо втрачено доступ до застосунку. Майстрам резервні коди не створюються.</p>
      </div>
      <form class="flex flex-wrap gap-2" @submit.prevent="regenerateRecoveryCodes">
        <BaseInput v-model="recoveryCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required placeholder="Код із застосунку" aria-label="Код для оновлення резервних кодів" />
        <BaseButton type="submit" variant="secondary" class="min-h-11 rounded-xl px-4" :loading="busyAction === 'recovery'" loading-label="Оновлення...">Створити нові коди</BaseButton>
      </form>
    </BaseCard>

    <section v-if="recoveryCodes.length" class="space-y-4 rounded-2xl border border-amber-400/40 bg-amber-500/10 p-5" aria-labelledby="security-recovery-codes-title">
      <div>
        <h2 id="security-recovery-codes-title" class="text-lg font-semibold text-ui-primary">Збережіть нові резервні коди</h2>
        <p class="mt-1 text-sm text-ui-secondary">Кожен код діє один раз. Після закриття цього повідомлення показати їх знову не можна.</p>
      </div>
      <ol class="grid gap-2 font-mono text-sm sm:grid-cols-2">
        <li v-for="code in recoveryCodes" :key="code" class="rounded-lg bg-ui-surface px-3 py-2 text-ui-primary">{{ code }}</li>
      </ol>
      <div class="flex flex-wrap gap-2">
        <BaseButton type="button" variant="secondary" class="min-h-11 rounded-xl px-4" @click="copyRecoveryCodes">Скопіювати коди</BaseButton>
        <BaseButton type="button" class="min-h-11 rounded-xl px-4" @click="dismissRecoveryCodes">Я зберіг коди</BaseButton>
      </div>
    </section>
  </div>
</template>
