<script setup lang="ts">
import type { CustomerCommunicationProfile } from '~/types/messaging'

const props = defineProps<{ customerId: number | string }>()
const api = useBackofficeApi()
const { canCreateMessagingDrafts } = useBackofficeAccess()
const { apiErrorMessage } = useBookingFormatting()
const toast = useBaseToastNotification()
const modal = useModal()
let controller = new AbortController()
onScopeDispose(() => controller.abort())
const manualDraft = reactive({ message: '' })
const connectLink = ref('')
const connectLinkLoading = ref(false)

const { data, pending, error, refresh } = await useAsyncData(
  () => `customer-${props.customerId}-communication`,
  () => api.getCustomerCommunication(props.customerId),
)

const preferences = reactive<Partial<CustomerCommunicationProfile>>({
  marketing_consent: false,
  opt_out: false,
  preferred_language: 'uk',
})

watch(() => props.customerId, () => {
  controller.abort()
  controller = new AbortController()
  manualDraft.message = ''
  preferences.marketing_consent = false
  preferences.opt_out = false
  preferences.preferred_language = 'uk'
}, { flush: 'sync' })

watch(data, value => {
  if (!value) return
  preferences.marketing_consent = value.marketing_consent
  preferences.opt_out = value.opt_out
  preferences.preferred_language = value.preferred_language
}, { immediate: true })

const openMessage = async () => {
  if (!canCreateMessagingDrafts.value) return
  const { signal } = controller
  const sent = await modal.open('messaging.manual', { customerId: props.customerId, draft: manualDraft }, { signal })
  if (!sent || signal.aborted) return
  manualDraft.message = ''
  await refresh()
}

const openPreferences = async () => {
  const { signal } = controller
  const saved = await modal.open('messaging.preferences', { customerId: props.customerId, draft: preferences }, { signal })
  if (saved && !signal.aborted) await refresh()
}

const loadConnectLink = async () => {
  connectLinkLoading.value = true
  try {
    const response = await api.getCustomerTelegramConnectLink(props.customerId)
    connectLink.value = response.connect_link
    toast.success('Telegram посилання створено.')
  }
  catch (cause) {
    connectLink.value = ''
    toast.error(apiErrorMessage(cause, 'Не вдалося створити Telegram посилання.'))
  }
  finally {
    connectLinkLoading.value = false
  }
}

const copyConnectLink = async () => {
  if (!connectLink.value || !import.meta.client) return
  await navigator.clipboard.writeText(connectLink.value)
  toast.success('Telegram посилання скопійовано.')
}
</script>

<template>
  <section class="messaging-page rounded-[1.75rem] border border-ui bg-ui-surface p-6 shadow-sm">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 class="text-xl font-semibold text-ui-primary">Комунікації</h2>
        <p class="mt-1 text-sm text-ui-secondary">Telegram, маркетингова згода, історія повідомлень і запити відгуків.</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <BaseButton variant="ghost" v-if="canCreateMessagingDrafts" class="rounded-full border border-ui px-4 py-2 text-sm" @click="openMessage">Надіслати повідомлення</BaseButton>
        <BaseButton variant="ghost" class="rounded-full border border-ui px-4 py-2 text-sm" @click="openPreferences">Оновити налаштування</BaseButton>
      </div>
    </div>

    <p v-if="pending" class="mt-5 rounded-2xl bg-ui-elevated p-4 text-sm text-ui-secondary">Завантажуємо комунікації...</p>
    <p v-else-if="error" class="mt-5 rounded-2xl bg-ui-danger-surface p-4 text-sm text-ui-danger">Комунікаційний профіль поки недоступний.</p>

    <template v-else-if="data">
      <div class="mt-5 grid gap-3 md:grid-cols-4">
        <div class="rounded-2xl bg-ui-elevated p-4">
          <p class="text-xs uppercase tracking-[0.18em] text-ui-secondary">Telegram</p>
          <p class="mt-2 font-semibold text-ui-primary">{{ data.telegram_chat_id || 'Немає chat_id' }}</p>
          <span class="mt-2 inline-flex rounded-full px-2 py-1 text-xs font-medium" :class="data.telegram_status === 'connected' ? 'bg-ui-success-surface text-ui-success' : 'bg-ui-warning-surface text-ui-warning'">{{ data.telegram_status }}</span>
          <BaseButton variant="ghost" v-if="data.telegram_status !== 'connected'" class="mt-3 rounded-full border border-ui px-3 py-2 text-xs font-medium text-ui-secondary disabled:opacity-50" :disabled="connectLinkLoading" @click="loadConnectLink">
            {{ connectLinkLoading ? 'Створюємо...' : 'Створити Telegram лінк' }}
          </BaseButton>
        </div>
        <div class="rounded-2xl bg-ui-elevated p-4">
          <p class="text-xs uppercase tracking-[0.18em] text-ui-secondary">Маркетинг</p>
          <p class="mt-2 font-semibold" :class="data.marketing_consent ? 'text-ui-success' : 'text-ui-danger'">{{ data.marketing_consent ? 'Дозволено' : 'Немає згоди' }}</p>
        </div>
        <div class="rounded-2xl bg-ui-elevated p-4">
          <p class="text-xs uppercase tracking-[0.18em] text-ui-secondary">Opt-out</p>
          <p class="mt-2 font-semibold" :class="data.opt_out ? 'text-ui-danger' : 'text-ui-success'">{{ data.opt_out ? 'Відписаний' : 'Активний' }}</p>
        </div>
        <div class="rounded-2xl bg-ui-elevated p-4">
          <p class="text-xs uppercase tracking-[0.18em] text-ui-secondary">Мова</p>
          <p class="mt-2 font-semibold text-ui-primary">{{ data.preferred_language }}</p>
        </div>
      </div>

      <div v-if="connectLink" class="mt-4 rounded-2xl ui-status-info p-4">
        <p class="type-eyebrow text-xs text-ui-primary">Telegram connect link</p>
        <p class="mt-2 break-all text-sm text-ui-secondary">{{ connectLink }}</p>
        <div class="mt-3 flex flex-wrap gap-2">
          <BaseButton class="rounded-full bg-slate-950 px-4 py-2 text-sm font-medium text-white" @click="copyConnectLink">Скопіювати</BaseButton>
          <NuxtLink :to="connectLink" target="_blank" rel="noopener noreferrer" class="rounded-full border border-ui px-4 py-2 text-sm font-medium text-ui-secondary">Відкрити</NuxtLink>
        </div>
      </div>

      <div class="mt-6 grid gap-6 xl:grid-cols-2">
        <div>
          <h3 class="font-semibold text-ui-primary">Історія повідомлень</h3>
          <MessagingSendLogsTable class="mt-3" :logs="data.message_history || []" />
        </div>
        <div>
          <h3 class="font-semibold text-ui-primary">Запити відгуків</h3>
          <MessagingSendLogsTable class="mt-3" :logs="data.review_requests || []" />
        </div>
      </div>
    </template>
  </section>
</template>
