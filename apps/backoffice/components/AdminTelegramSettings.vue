<script setup lang="ts">
import type { AdminTelegramState } from '~/types/adminTelegram'

const api = useAdminTelegramApi()
const ask = useConfirm()
const state = ref<AdminTelegramState | null>(null)
const busy = ref(false)
const error = ref('')
const verified = ref(false)
const consent = ref(false)
const code = ref('')
let launchUrl = ''
const hasLaunch = ref(false)
let expiration: ReturnType<typeof setTimeout> | undefined
let alive = true
const canSetup = computed(() => Boolean(verified.value && state.value?.available && state.value?.eligible))

const clearSecrets = () => {
  launchUrl = ''
  hasLaunch.value = false
  code.value = ''
  clearTimeout(expiration)
}
const acceptState = (result: AdminTelegramState) => {
  state.value = result
  verified.value = true
  const expired = result.expires_at !== null && Date.parse(result.expires_at) <= Date.now()
  if (expired && result.pending === 'start' && !result.connected) {
    error.value = 'Час підключення минув. Оновіть стан і створіть нове посилання.'
  }
  if (result.connected || result.pending === 'confirm' || !result.pending || !result.available || !result.eligible || expired) clearSecrets()
}
const refresh = async () => {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const result = await api.getMine()
    if (!alive) return
    acceptState(result)
  } catch {
    verified.value = false
    clearSecrets()
    if (alive) error.value = 'Не вдалося перевірити Telegram. Оновіть стан перед наступною дією.'
  } finally {
    if (alive) busy.value = false
  }
}
const createLink = async () => {
  if (busy.value || !consent.value || !canSetup.value || state.value?.connected) return
  busy.value = true
  error.value = ''
  clearSecrets()
  try {
    const result = await api.createLink()
    if (!alive) return
    const remaining = Date.parse(result.expires_at) - Date.now()
    if (!/^https:\/\/t\.me\/[A-Za-z0-9_]{5,32}\?start=a_[A-Za-z0-9_-]{32}$/.test(result.connect_link)
      || !Number.isFinite(remaining) || remaining <= 0 || remaining > 5 * 60_000 + 5000) {
      error.value = 'Посилання недоступне. Оновіть стан і спробуйте ще раз.'
      return
    }
    launchUrl = result.connect_link
    hasLaunch.value = true
    expiration = setTimeout(() => {
      clearSecrets()
      error.value = 'Час підключення минув. Оновіть стан і створіть нове посилання.'
    }, remaining)
    const current = await api.getMine()
    if (alive) acceptState(current)
  } catch {
    verified.value = false
    clearSecrets()
    if (alive) error.value = 'Не вдалося підготувати підключення. Оновіть стан перед повторною спробою.'
  } finally {
    if (alive) busy.value = false
  }
}
const openBot = () => {
  if (!launchUrl || busy.value) return
  const destination = launchUrl
  clearSecrets()
  window.open(destination, '_blank', 'noopener,noreferrer')
}
const confirm = async () => {
  if (busy.value || !canSetup.value || !/^[0-9]{8}$/.test(code.value)) return
  busy.value = true
  error.value = ''
  const submittedCode = code.value
  clearSecrets()
  try {
    const result = await api.confirm(submittedCode)
    if (alive) acceptState(result)
  } catch {
    verified.value = false
    clearSecrets()
    if (alive) error.value = 'Код не підтверджено. Перевірте його та строк дії. За потреби оновіть стан.'
  } finally {
    if (alive) busy.value = false
  }
}
const setNewOrders = async (enabled: boolean) => {
  if (busy.value || !state.value?.connected || !canSetup.value) return
  busy.value = true
  error.value = ''
  try {
    const result = await api.setNewOrders(enabled)
    if (alive) acceptState(result)
  } catch {
    verified.value = false
    clearSecrets()
    if (alive) error.value = 'Налаштування не підтверджено. Оновіть стан перед повторною спробою.'
  } finally {
    if (alive) busy.value = false
  }
}
const disconnect = () => ask({
  title: 'Відключити Telegram адміністратора?',
  message: 'Сповіщення про замовлення припиняться. Окреме підключення майстра залишиться без змін.',
  confirmLabel: 'Відключити',
  destructive: true,
  onConfirm: async () => {
    if (busy.value) return false
    busy.value = true
    clearSecrets()
    consent.value = false
    try {
      const result = await api.disconnect()
      if (alive) acceptState(result)
    } catch {
      verified.value = false
      clearSecrets()
      return 'Не вдалося відключити Telegram. Оновіть стан перед повторною спробою.'
    } finally {
      if (alive) busy.value = false
    }
  },
})
onMounted(() => {
  void refresh()
  window.addEventListener('focus', refresh)
})
onBeforeUnmount(() => {
  alive = false
  clearSecrets()
  window.removeEventListener('focus', refresh)
})
</script>

<template>
  <BaseCard padding="md" class="space-y-4" aria-labelledby="admin-telegram-heading" data-sentry-mask>
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="admin-telegram-heading" class="text-lg font-semibold text-ui-primary">Telegram адміністратора</h2>
        <p class="mt-1 text-sm text-ui-secondary">Нові замовлення з сайту в тому самому боті Soul Cuts. Підключення майстра для записів — окреме.</p>
      </div>
      <BaseButton type="button" variant="secondary" :loading="busy" @click="refresh">Оновити стан</BaseButton>
    </div>
    <BaseNotice v-if="error" tone="warning" role="alert">{{ error }}</BaseNotice>
    <BaseLoader v-if="!state && busy" label="Перевірка Telegram адміністратора" />
    <template v-if="state">
      <div class="flex flex-wrap gap-2" role="status">
        <BaseBadge :tone="state.connected ? 'success' : 'neutral'">{{ state.connected ? 'Підключено' : 'Не підключено' }}</BaseBadge>
        <BaseBadge v-if="state.connected" :tone="state.new_orders ? 'info' : 'neutral'">{{ state.new_orders ? 'Нові замовлення: увімкнено' : 'Нові замовлення: вимкнено' }}</BaseBadge>
      </div>
      <BaseNotice v-if="!canSetup" tone="info">Підключення недоступне або стан не підтверджено. Оновіть стан за потреби. Наявне підключення можна відключити.</BaseNotice>
      <template v-else-if="!state.connected">
        <p v-if="state.pending" class="text-sm text-ui-secondary" role="status">{{ state.pending === 'confirm' ? 'Telegram очікує підтвердження в цьому браузері.' : 'Підключення розпочато. Відкрийте бота, натисніть Start і поверніться з кодом.' }}</p>
        <BaseCheckbox v-model="consent" :disabled="busy" label="Хочу підключити власний приватний Telegram до цього облікового запису адміністратора" />
        <div class="flex flex-wrap gap-2">
          <BaseButton v-if="!hasLaunch" type="button" variant="secondary" :disabled="!consent || busy" @click="createLink">{{ state.pending ? 'Створити нове посилання' : 'Підключити Telegram' }}</BaseButton>
          <BaseButton v-else type="button" variant="primary" :disabled="busy" @click="openBot">Відкрити бота в Telegram</BaseButton>
        </div>
        <p class="text-xs text-ui-muted">Посилання одноразове, діє до 5 хвилин. Підтверджуйте лише власний чат. Нові замовлення вмикаються окремо після підтвердження.</p>
        <form v-if="state.pending" class="flex flex-wrap items-end gap-3" @submit.prevent="confirm">
          <BaseInput v-model="code" label="Код із Telegram" inputmode="numeric" autocomplete="off" maxlength="8" pattern="[0-9]{8}" required :disabled="busy" hint="8 цифр, включно з початковими нулями" data-sentry-mask />
          <BaseButton type="submit" variant="primary" :disabled="busy || !/^[0-9]{8}$/.test(code)" :loading="busy">Підтвердити мій Telegram</BaseButton>
        </form>
      </template>
      <BaseToggle v-if="state.connected && canSetup" :model-value="state.new_orders" :loading="busy" label="Нові замовлення з сайту" @update:model-value="setNewOrders" />
      <BaseButton v-if="state.connected || state.pending" type="button" variant="danger-outline" :disabled="busy" @click="disconnect">{{ state.connected ? 'Відключити Telegram адміністратора' : 'Скасувати підключення' }}</BaseButton>
    </template>
  </BaseCard>
</template>
