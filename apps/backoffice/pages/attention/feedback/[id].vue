<script setup lang="ts">
import type { AttentionFeedback } from '~/types/attention'
definePageMeta({ middleware: [() => { if (!useAuthStore().user?.is_superuser) return navigateTo('/dashboard') }] })
const route = useRoute()
const api = useBackofficeApi()
const auth = useAuthStore()
const feedback = ref<AttentionFeedback | null>(null)
const loading = ref(false)
const sending = ref(false)
const error = ref('')
const notice = ref('')
const reply = ref('')
const id = computed(() => Number(route.params.id))
const deliveryLabels = { queued: 'У черзі', sending: 'Надсилається', sent: 'Надіслано', failed: 'Помилка надсилання', uncertain: 'Результат невідомий' }
const purposeLabels = { inbox: 'Адміністрації', ack: 'Підтвердження звернення', reply: 'Відповідь клієнту' }
let revision = 0
watch([() => auth.user?.id, () => auth.sessionRevision, () => auth.pendingPrincipalChange], () => {
  revision++
  feedback.value = null
  reply.value = ''
  notice.value = ''
}, { flush: 'sync' })
async function load() {
  if (!auth.user?.is_superuser || auth.pendingPrincipalChange) return
  const current = ++revision
  loading.value = true
  error.value = ''
  try {
    if (!Number.isSafeInteger(id.value) || id.value < 1) throw new Error('Invalid feedback id')
    const result = await api.getAttentionFeedback(id.value)
    if (current === revision) feedback.value = result
  } catch { if (current === revision) error.value = 'Звернення недоступне або його не вдалося завантажити.' }
  finally { if (current === revision) loading.value = false }
}
async function send() {
  if (sending.value || !feedback.value || !reply.value.trim() || reply.value.length > 480 || !auth.user?.is_superuser || auth.pendingPrincipalChange) return
  const current = revision
  sending.value = true
  error.value = ''
  notice.value = ''
  try {
    await api.replyAttentionFeedback(id.value, reply.value.trim())
    if (current !== revision) return
    notice.value = 'Відповідь прийнята до надсилання. Це не підтвердження доставки.'
    reply.value = ''
    await load()
  } catch { if (current === revision) error.value = 'Відповідь не підтверджено. Оновіть звернення перед повтором; інша відповідь може бути вже прийнята.' }
  finally { sending.value = false }
}
onMounted(load)
watch(id, () => { feedback.value = null; reply.value = ''; notice.value = ''; void load() })
</script>

<template>
  <div class="mx-auto max-w-3xl space-y-5 px-3">
    <header class="space-y-2"><h1 class="text-2xl font-semibold text-ui-primary">Звернення клієнта</h1><p class="text-sm text-ui-muted">Внутрішня робота зі зверненням та станом доставки відповіді.</p></header>
    <BaseNotice v-if="error" tone="danger" role="alert">{{ error }} <BaseButton variant="ghost" @click="load">Оновити</BaseButton></BaseNotice>
    <BaseNotice v-if="notice" tone="success" role="status">{{ notice }}</BaseNotice>
    <BaseLoader v-if="loading" label="Завантаження звернення" />
    <template v-else-if="feedback">
      <BaseCard class="space-y-4">
        <h2 class="font-semibold">Звернення #{{ feedback.id }}</h2>
        <dl class="grid gap-2 text-sm"><div><dt class="text-ui-muted">Ім’я</dt><dd>{{ feedback.name }}</dd></div><div><dt class="text-ui-muted">Тема</dt><dd>{{ feedback.topic }}</dd></div></dl>
        <p class="whitespace-pre-wrap break-words text-sm">{{ feedback.text }}</p>
        <NuxtLink v-if="feedback.order_id" :to="`/orders/${feedback.order_id}`" class="text-sm text-ui-accent underline">Пов’язане замовлення #{{ feedback.order_id }}</NuxtLink>
      </BaseCard>
      <BaseCard class="space-y-3">
        <h2 class="font-semibold">Відповідь</h2>
        <p v-if="feedback.reply" class="whitespace-pre-wrap break-words text-sm">{{ feedback.reply }}</p>
        <form v-else class="space-y-3" @submit.prevent="send">
          <BaseTextarea v-model="reply" label="Текст відповіді" :maxlength="480" :disabled="sending" hint="До 480 символів. Надсилання не закриває задачу." required />
          <BaseButton variant="primary" type="submit" :loading="sending" :disabled="!reply.trim() || reply.length > 480">Надіслати відповідь</BaseButton>
        </form>
        <BaseEmptyState v-if="!feedback.deliveries.length" compact title="Підтверджених даних доставки немає" />
        <ul v-else class="space-y-2 text-sm"><li v-for="(delivery, index) in feedback.deliveries" :key="index" class="flex flex-wrap items-center gap-2"><span>{{ purposeLabels[delivery.purpose] }}</span><BaseBadge :tone="delivery.status === 'failed' ? 'danger' : delivery.status === 'sent' ? 'success' : 'neutral'">{{ deliveryLabels[delivery.status] }}</BaseBadge><span class="text-ui-muted">Спроб: {{ delivery.attempts }}</span></li></ul>
        <p class="text-xs text-ui-muted">Список показує доставку email. Стан SMS тут недоступний.</p>
        <BaseButton variant="secondary" @click="load">Оновити стан</BaseButton>
      </BaseCard>
    </template>
  </div>
</template>
