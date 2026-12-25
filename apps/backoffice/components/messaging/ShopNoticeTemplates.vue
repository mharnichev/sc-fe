<script setup lang="ts">
import { validateShopNoticeBody } from '~/types/shopNotices'
import type { ShopNoticeDraft, ShopNoticeKind, ShopNoticePreview, ShopNoticeTemplate } from '~/types/shopNotices'

const api = useShopNoticesApi()
const templates = ref<ShopNoticeTemplate[]>([])
const selectedKey = ref('')
const body = ref('')
const quote = ref<string | number | null>('')
const busy = ref(false)
const message = ref('')
const conflict = ref(false)
const preview = ref<ShopNoticePreview | null>(null)
const previewDraft = ref('')
const labels: Record<ShopNoticeKind, string> = {
  created: 'Замовлення прийнято', dispatched: 'Відправлено Новою поштою', paid: 'Оплату підтверджено',
  receipt: 'Чек доступний', pickup: 'Готове до самовивозу', cancelled: 'Замовлення скасовано',
  refunded: 'Повернення коштів підтверджено', feedback_received: 'Звернення прийнято', feedback_answer: 'Відповідь на звернення',
}
const key = (item: ShopNoticeTemplate) => `${item.kind}/${item.locale}`
const selected = computed(() => templates.value.find(item => key(item) === selectedKey.value))
const options = computed(() => templates.value.map(item => ({ value: key(item), label: `${labels[item.kind]} · ${item.locale === 'uk' ? 'Українська' : 'English'}` })))
const requiredHint = computed(() => selected.value?.required.map(name => `{${name}}`).join(', ') || 'немає')
const validation = computed(() => selected.value ? validateShopNoticeBody(body.value, selected.value.required) : '')
const quoteError = computed(() => quote.value !== '' && quote.value !== null && (!Number.isFinite(Number(quote.value)) || Number(quote.value) < 0) ? 'Вкажіть невід’ємну ціну сегмента.' : '')
const draft = computed<ShopNoticeDraft>(() => ({ body: body.value, ...(quote.value !== '' && quote.value !== null ? { unit_cost_uah: Number(quote.value) } : {}) }))
const draftKey = computed(() => JSON.stringify(draft.value))
const currentPreview = computed(() => previewDraft.value === draftKey.value ? preview.value : null)

const select = (value: string | number | boolean | null) => {
  selectedKey.value = String(value || '')
  body.value = selected.value?.body || ''
  preview.value = null
  previewDraft.value = ''
  conflict.value = false
  message.value = ''
}
const load = async () => {
  busy.value = true
  message.value = ''
  try {
    templates.value = await api.list()
    select(templates.value.some(item => key(item) === selectedKey.value) ? selectedKey.value : templates.value[0] ? key(templates.value[0]) : '')
  } catch {
    message.value = 'Не вдалося завантажити SMS-сценарії магазину. Спробуйте ще раз.'
  } finally { busy.value = false }
}
const run = async (save: boolean) => {
  const item = selected.value
  if (!item || busy.value || validation.value || quoteError.value || conflict.value || (save && !currentPreview.value)) return
  busy.value = true
  message.value = ''
  try {
    if (save) {
      const updated = await api.save(item.kind, item.locale, { ...draft.value, version: item.version })
      templates.value = templates.value.map(existing => key(existing) === key(updated) ? updated : existing)
      body.value = updated.body
      preview.value = updated.preview
      previewDraft.value = draftKey.value
      message.value = 'Шаблон збережено. Повідомлення не надсилалися.'
    } else {
      preview.value = await api.preview(item.kind, item.locale, draft.value)
      previewDraft.value = draftKey.value
    }
  } catch (error) {
    const failure = error as { statusCode?: number; response?: { status?: number } }
    conflict.value = (failure.response?.status ?? failure.statusCode) === 409
    message.value = conflict.value
      ? 'Шаблон змінив інший адміністратор. Ваш текст залишено нижче. Скопіюйте його за потреби й завантажте актуальну версію перед редагуванням.'
      : 'Не вдалося виконати дію. Перевірте змінні та доступ і повторіть спробу.'
  } finally { busy.value = false }
}
onMounted(load)
</script>

<template>
  <BaseCard class="space-y-4 p-4 sm:p-6" aria-labelledby="shop-notice-title">
    <div>
      <h2 id="shop-notice-title" class="text-xl font-semibold text-ui-primary">SMS магазину</h2>
      <p class="mt-1 text-sm text-ui-secondary">Транзакційні сценарії UA / EN. Створення замовлення та фактичне відправлення завжди передбачають SMS; інші події — SMS за відсутності email. Збереження не надсилає повідомлень.</p>
    </div>
    <BaseNotice v-if="message" :tone="conflict ? 'warning' : 'info'" role="status">{{ message }}</BaseNotice>
    <BaseLoader v-if="busy && !templates.length" label="Завантажуємо SMS-сценарії магазину…" />
    <BaseEmptyState v-else-if="!templates.length" title="SMS-сценарії недоступні">
      <template #actions><BaseButton :loading="busy" variant="secondary" @click="load">Повторити</BaseButton></template>
    </BaseEmptyState>
    <template v-if="selected">
      <BaseSelect :model-value="selectedKey" :options="options" label="Сценарій та мова" :disabled="busy" @update:model-value="select" />
      <div class="grid gap-5 lg:grid-cols-2">
        <div class="space-y-4">
          <BaseTextarea v-model="body" label="Текст SMS" :rows="6" :maxlength="480" :disabled="busy" :error="validation" :hint="`${body.length}/480 символів. Змінні в одинарних дужках, кожна рівно один раз.`" />
          <p class="break-words text-sm text-ui-secondary">Обов’язкові змінні: {{ requiredHint }}</p>
          <BaseInput v-model="quote" type="number" min="0" step="0.01" label="Ціна сегмента, грн (необов’язково)" hint="Лише для оцінки; ціна не зберігається. Це не тариф провайдера." :error="quoteError" :disabled="busy" />
          <div class="flex flex-wrap gap-2">
            <BaseButton variant="secondary" :loading="busy" :disabled="!!validation || !!quoteError || conflict" @click="run(false)">Перевірити та переглянути</BaseButton>
            <BaseButton variant="primary" :loading="busy" :disabled="!currentPreview || !!validation || !!quoteError || conflict" @click="run(true)">Зберегти шаблон</BaseButton>
            <BaseButton v-if="conflict" variant="secondary" :disabled="busy" @click="load">Завантажити актуальну версію</BaseButton>
          </div>
        </div>
        <BaseCard variant="subtle" class="min-w-0 space-y-3 p-4" aria-live="polite">
          <h3 class="font-semibold text-ui-primary">Синтетичний перегляд</h3>
          <template v-if="currentPreview">
            <p class="whitespace-pre-wrap break-words text-sm text-ui-primary">{{ currentPreview.sample }}</p>
            <p class="text-sm text-ui-secondary">{{ currentPreview.encoding }} · {{ currentPreview.units }} одиниць · {{ currentPreview.segments }} SMS-сегментів</p>
            <p class="text-sm text-ui-secondary">Орієнтовна вартість: {{ currentPreview.cost_uah === null ? 'вкажіть ціну сегмента' : `${currentPreview.cost_uah.toFixed(2)} грн` }}</p>
            <p class="text-xs text-ui-muted">Точний серверний приклад із вигаданими даними. Реальні посилання клієнтів тут не відображаються.</p>
          </template>
          <p v-else class="text-sm text-ui-muted">Натисніть «Перевірити та переглянути» після змін. Перед збереженням потрібен актуальний серверний перегляд.</p>
        </BaseCard>
      </div>
    </template>
  </BaseCard>
</template>
