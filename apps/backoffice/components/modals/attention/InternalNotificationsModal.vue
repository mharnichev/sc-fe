<script setup lang="ts">
import BaseNotice from '~/components/BaseNotice.vue'
import BaseCard from '~/components/BaseCard.vue'
import type { ModalEvents } from '../../../utils/modal-registry'
import type { AttentionEvent, AttentionFilter, AttentionState } from '~/types/attention'
import { attentionLabels } from '~/types/attention'
import { attentionTone } from '~/utils/attention'
const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<ModalEvents<'attention.list'>>()
const attention = useAttentionStore()
const modal = useModal()
const api = useBackofficeApi()
const auth = useAuthStore()
const changingState = ref<number | null>(null)
async function changeState(item: AttentionEvent, state: AttentionState) {
  if (attention.role !== 'admin' || changingState.value !== null) return
  const principal = auth.user?.id
  const revision = auth.sessionRevision
  changingState.value = item.id
  try {
    await api.updateAttentionState(item.id, state)
    if (auth.user?.id !== principal || auth.sessionRevision !== revision) return
    await attention.load()
  } catch { if (auth.user?.id === principal && auth.sessionRevision === revision) attention.error = 'Не вдалося змінити стан задачі. Спробуйте ще раз.' }
  finally { changingState.value = null }
}
const tabs = [{ value: 'new', label: 'Нові' }, { value: 'viewed', label: 'Переглянуті' }, { value: 'all', label: 'Усі' }]
const visibleItems = computed(() => attention.items.filter(item => attention.filter === 'all' || item.unread === (attention.filter === 'new')))
const groups = computed(() => [
  { label: 'Нові', items: visibleItems.value.filter(item => item.unread) },
  { label: 'Переглянуті', items: visibleItems.value.filter(item => !item.unread) },
].filter(group => group.items.length))
let lastFocusRefresh = 0
function refreshOnFocus() {
  if (!props.modelValue || Date.now() - lastFocusRefresh < 30_000) return
  lastFocusRefresh = Date.now()
  void attention.load()
}
onMounted(() => window.addEventListener('focus', refreshOnFocus))
onBeforeUnmount(() => window.removeEventListener('focus', refreshOnFocus))
const states = { new: 'Потребує дії', in_work: 'У роботі', resolved: 'Вирішено' }
const date = (value: string) => new Intl.DateTimeFormat('uk-UA', { timeZone: 'Europe/Kyiv', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
watch(() => props.modelValue, open => { if (open) { void attention.load(); void attention.refreshCount(true) } }, { immediate: true })
async function setFilter(value: string | number) {
  if (attention.loading) return
  attention.filter = value as AttentionFilter
  await attention.load()
}
async function activate(item: AttentionEvent) {
  if (!await attention.markRead(item)) return
  emit('update:modelValue', false)
  if (item.target === 'booking') {
    await modal.open('booking.details', { bookingId: item.entity_id, personal: true })
  } else if (item.target === 'order') {
    await navigateTo(`/orders/${item.entity_id}`)
  } else if (item.target === 'master') {
    await navigateTo({ path: '/masters', query: { registration: item.entity_id }, hash: '#master-registrations' })
  } else if (item.target === 'feedback') {
    await navigateTo(`/attention/feedback/${item.entity_id}`)
  }
}
</script>

<template>
  <BaseModal compact :model-value="modelValue" aria-label="Внутрішні сповіщення" max-width-class="max-w-2xl"
    @after-leave="emit('after-leave')" @update:model-value="emit('update:modelValue', $event)">
    <template #head><ModalHeading @close="emit('update:modelValue', false)">Внутрішні сповіщення</ModalHeading></template>
    <template #body>
      <div class="space-y-4">
        <p class="text-sm text-ui-muted">Перегляд сповіщення не закриває пов’язану задачу.</p>
        <BaseTabs list-class="!flex w-full" tab-class="!min-w-0 flex-1 !px-2" :model-value="attention.filter" :tabs="tabs.map(tab => ({ ...tab, disabled: attention.loading }))" aria-label="Стан перегляду" @update:model-value="setFilter">
          <template #default="{ panelId, tabId }">
            <div :id="panelId" role="tabpanel" :aria-labelledby="tabId" class="mt-4 space-y-4" :aria-busy="attention.loading">
              <BaseNotice v-if="attention.error" tone="danger" role="alert">{{ attention.error }} <BaseButton variant="ghost" @click="attention.load()">Повторити</BaseButton></BaseNotice>
              <BaseLoader v-if="attention.loading && !attention.items.length" label="Завантаження сповіщень" />
              <BaseEmptyState v-else-if="!visibleItems.length && !attention.error" title="Сповіщень немає" description="Історія переглянутих сповіщень доступна на вкладці «Переглянуті»." />
              <section v-for="group in groups" :key="group.label" :aria-label="group.label" class="space-y-2">
                <h2 class="text-xs font-semibold uppercase tracking-wide text-ui-muted">{{ group.label }}</h2>
                <ul class="space-y-2">
                  <li v-for="item in group.items" :key="item.id">
                    <component :is="item.unread ? BaseNotice : BaseCard" v-bind="item.unread ? { tone: attentionTone(item) } : { padding: 'sm' as const, variant: 'subtle' as const }">
                      <div class="flex flex-wrap items-center gap-2 text-xs text-ui-muted">
                        <span v-if="item.unread" class="h-2 w-2 rounded-full bg-[var(--bo-action)]" aria-hidden="true" />
                        <span>{{ item.unread ? 'Нове · не переглянуто' : 'Переглянуто' }}</span>
                        <time :datetime="item.created_at">{{ date(item.created_at) }}</time>
                        <BaseBadge v-if="item.state" :tone="item.state === 'resolved' ? 'neutral' : 'warning'">{{ states[item.state] }}</BaseBadge>
                        <BaseBadge v-if="item.priority === 'critical'" tone="danger">Критичне</BaseBadge>
                        <BaseBadge v-else-if="item.priority === 'high'" tone="warning">Важливе</BaseBadge>
                      </div>
                      <BaseButton variant="ghost" button-class="!justify-start" class="mt-1 w-full justify-start text-left whitespace-normal" :class="item.unread ? 'font-semibold' : 'text-ui-secondary'"
                        :loading="attention.reading === item.id" :disabled="attention.reading !== null" @click="activate(item)">
                        {{ attentionLabels[item.kind] }} <span class="ml-1">#{{ item.entity_id }}</span>
                        <span class="sr-only"> — {{ item.unread ? 'позначити переглянутим і відкрити' : 'відкрити' }}</span>
                      </BaseButton>
                      <div v-if="attention.role === 'admin' && item.state && item.state !== 'resolved'" class="mt-2 flex flex-wrap gap-2">
                        <BaseButton v-if="item.state === 'new'" size="sm" variant="secondary" :loading="changingState === item.id" :disabled="changingState !== null" @click="changeState(item, 'in_work')">Взяти в роботу</BaseButton>
                        <BaseButton v-if="item.state === 'in_work'" size="sm" variant="secondary" :loading="changingState === item.id" :disabled="changingState !== null" @click="changeState(item, 'resolved')">Позначити вирішеним</BaseButton>
                      </div>
                    </component>
                  </li>
                </ul>
              </section>
              <BaseButton v-if="attention.nextBefore" variant="secondary" :loading="attention.loading" @click="attention.load(true)">Ще сповіщення</BaseButton>
            </div>
          </template>
        </BaseTabs>
      </div>
    </template>
  </BaseModal>
</template>
