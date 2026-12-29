<script setup lang="ts">
import { FunnelIcon, GiftIcon, CalendarDaysIcon, PlusIcon, ArrowPathIcon, CheckCircleIcon } from '@heroicons/vue/24/outline'
import RewardPeriodFilter from './RewardPeriodFilter.vue'
import MasterSales from './MasterSales.vue'
import RewardDistribution from './RewardDistribution.vue'
import RewardEntries from './RewardEntries.vue'
import RewardSettlementHistory from './RewardSettlementHistory.vue'
import RewardTransferForm from './RewardTransferForm.vue'
import RewardReviewForm from './RewardReviewForm.vue'
import type { Master } from '~/composables/useBackofficeApi'
import type { RewardCandidate, RewardEntry, RewardMaster, RewardPage, RewardPolicy, RewardPreview, RewardSelection, RewardSettlement, RewardSummary } from '~/types/masterRewards'
import type { RewardEntryView, RewardSettlementView } from '~/types/masterRewardsView'
import { rewardDate, rewardMoney, rewardPercent, rewardRange, parseRewardRate } from '~/utils/masterRewardsView'
import { rewardError } from '~/composables/useMasterRewardsCommand'
const props = defineProps<{ admin: boolean }>()
const auth = useAuthStore(), api = useApi(), command = useMasterRewardsCommand()
const root = '/backoffice/master-rewards'
const permitted = computed(() => !!auth.user?.is_active && (!props.admin || !!auth.user.is_superuser))
const { getPublicMasters } = useBackofficeApi()
const profiles = shallowRef(new Map<number, Master>())
watch(() => props.admin && permitted.value && auth.user?.id, async (userId, _, onCleanup) => {
  profiles.value = new Map()
  if (!userId) return
  let current = true
  onCleanup(() => { current = false })
  try {
    const list = await getPublicMasters()
    if (current) profiles.value = new Map(list.map(master => [master.id, master]))
  } catch {
    // Reward data remains usable with initials if public profiles are unavailable.
  }
}, { immediate: true })
const range = ref(rewardRange('month')), masterId = ref(''), page = ref(1), historyPage = ref(1)
const paidFrom = ref(''), paidTo = ref('')
const entries = ref<RewardEntry[]>([]), summaries = ref<RewardSummary[]>([]), settlements = ref<RewardSettlement[]>([]), masters = ref<RewardMaster[]>([])
const masterOptions = computed(() => masters.value.map(master => ({ ...profiles.value.get(master.id), ...master })))
const total = ref(0), historyTotal = ref(0), policy = ref<RewardPolicy | null>(null)
const loading = ref(false), error = ref(''), notice = ref('')
const showPolicy = ref(false), showEntry = ref(false)
const selected = ref<number[]>([]), rateDraft = ref(''), policyReason = ref(''), unsetRate = ref(false)
const orderInput = ref(''), candidates = ref<RewardCandidate[]>([]), candidateId = ref(''), beneficiaryId = ref(''), entryReason = ref('')
const searched = ref(false)
const candidateOptions = computed(() => candidates.value.map(c => ({
  value: String(c.order_item_id),
  label: [c.product_name, c.quantity + ' шт.', rewardMoney(c.base_minor)].join(' · '),
})))
const candidateBusy = ref(false), candidateError = ref('')
const reviewEntry = ref<RewardEntryView | null>(null)
const preview = ref<RewardPreview | null>(null), previewBusy = ref(false), previewError = ref(''), previewSelection = ref<RewardSelection | null>(null)
const previewViews = ref<RewardEntryView[]>([]), previewMasterName = ref('')
const locked = computed(() => loading.value || previewBusy.value || command.busy.value || command.storageFault.value || !!command.saved.value)
let generation = 0, candidateGeneration = 0
onScopeDispose(() => { generation++; candidateGeneration++ })
const viewEntry = (e: RewardEntry): RewardEntryView => ({ id: e.id, master: e.master_name, masterId: e.master_id, profile: profiles.value.get(e.master_id), orderItemId: e.order_item_id, orderId: e.order_id, product: e.product_name, soldAt: e.sold_at, quantity: e.quantity, basisMinor: e.base_minor, rateBps: e.rate_bps, rewardMinor: e.reward_minor, state: e.status, needsReview: e.needs_review, canSettle: e.status === 'pending' && !e.needs_review && e.settlement_id == null })
const entryViews = computed(() => entries.value.map(viewEntry))
const historyViews = computed<RewardSettlementView[]>(() => settlements.value.map(s => ({ id: s.id, master: s.master_name, masterId: s.master_id, profile: profiles.value.get(s.master_id), amountMinor: s.total_minor, handedAt: s.paid_at, recordedAt: s.created_at, entryIds: s.entry_ids })))
const selectedEntries = computed(() => entries.value.filter(e => selected.value.includes(e.id)))
const selectedViews = computed(() => selectedEntries.value.map(viewEntry))
const selectionTotal = computed(() => selectedEntries.value.reduce((sum, e) => sum + e.reward_minor, 0))
const recipient = computed(() => selectedEntries.value[0])
const selectionMasterId = computed(() => recipient.value?.master_id ?? (masterId.value ? Number(masterId.value) : undefined))
const currentCandidate = computed(() => candidates.value.find(c => c.order_item_id === Number(candidateId.value)))
const managementScope = () => props.admin ? { master_id: masterId.value ? Number(masterId.value) : undefined } : {}
const read = <T,>(path: string, query: Record<string, string | number | undefined> = {}) => api<T>(`${root}${path}`, { query, cache: 'no-store', retry: 0 })
const load = async () => {
  const request = ++generation
  selected.value = []; preview.value = null; previewSelection.value = null; previewError.value = ''
  if (!permitted.value) { entries.value = []; summaries.value = []; settlements.value = []; masters.value = []; policy.value = null; return }
  loading.value = true; error.value = ''
  try {
    const prefix = props.admin ? '' : '/me'
    const query = { ...managementScope(), date_from: range.value.from, date_to: range.value.to }
    const [e, s, h, p, m] = await Promise.all([
      read<RewardPage<RewardEntry>>(`${prefix}/entries`, { ...query, page: page.value, page_size: 20 }),
      read<{ currency: 'UAH', items: RewardSummary[] }>(`${prefix}/summary`, query),
      read<RewardPage<RewardSettlement>>(`${prefix}/settlements`, { ...managementScope(), date_from: props.admin ? paidFrom.value || undefined : undefined, date_to: props.admin ? paidTo.value || undefined : undefined, page: historyPage.value, page_size: 20 }),
      props.admin ? read<RewardPolicy>('/policy') : Promise.resolve(null),
      props.admin ? read<{ items: RewardMaster[] }>('/masters') : Promise.resolve({ items: [] }),
    ])
    if (request !== generation) return
    entries.value = e.items; total.value = e.total; summaries.value = s.items; settlements.value = h.items; historyTotal.value = h.total; policy.value = p; masters.value = m.items
  }
  catch (cause) { if (request === generation) { entries.value = []; summaries.value = []; settlements.value = []; policy.value = null; error.value = rewardError(cause) } }
  finally { if (request === generation) loading.value = false }
}
watch([() => auth.user?.id, permitted], () => {
  entries.value = []; summaries.value = []; settlements.value = []; masters.value = []; policy.value = null; selected.value = []; preview.value = null; previewSelection.value = null; previewError.value = ''
  candidates.value = []; candidateId.value = ''; beneficiaryId.value = ''; entryReason.value = ''; orderInput.value = ''; candidateError.value = ''; notice.value = ''; policyReason.value = ''; rateDraft.value = ''; masterId.value = ''; paidFrom.value = ''; paidTo.value = ''; reviewEntry.value = null
  candidateGeneration++; searched.value = false; page.value = 1; historyPage.value = 1; void load()
}, { immediate: true, flush: 'sync' })
const applyRange = (value: { from: string, to: string }, master: string) => {
  range.value = value
  if (master !== masterId.value) historyPage.value = 1
  masterId.value = master
  page.value = 1
  void load()
}
const run = async (body: Parameters<typeof command.execute>[0]) => {
  notice.value = ''
  if (await command.execute(body)) { notice.value = 'Запис збережено.'; searched.value = false; candidates.value = []; candidateId.value = ''; entryReason.value = ''; policyReason.value = ''; rateDraft.value = ''; reviewEntry.value = null; preview.value = null; await load() }
  else if (!command.saved.value) await load()
}
const savePolicy = () => {
  if (locked.value || !policy.value || !policyReason.value.trim()) return
  const rate = unsetRate.value ? null : parseRewardRate(rateDraft.value)
  if (!unsetRate.value && rate == null) return
  return run({ kind: 'policy', method: 'PUT', path: '/policy', body: { expected_revision: policy.value.revision, rate_bps: rate, reason: policyReason.value.trim() } })
}
watch(orderInput, () => { candidateGeneration++; searched.value = false; candidates.value = []; candidateId.value = ''; candidateError.value = ''; candidateBusy.value = false })
const findCandidates = async () => {
  if (locked.value || candidateBusy.value || !/^\d+$/.test(orderInput.value) || Number(orderInput.value) < 1) return
  const request = ++candidateGeneration
  candidateBusy.value = true; candidateError.value = ''; candidates.value = []; candidateId.value = ''
  try {
    const result = await read<{ items: RewardCandidate[], currency: 'UAH' }>('/candidates', { order_id: Number(orderInput.value) })
    if (request === candidateGeneration) { candidates.value = result.items; searched.value = true }
  }
  catch (cause) { if (request === candidateGeneration) candidateError.value = rewardError(cause) }
  finally { if (request === candidateGeneration) candidateBusy.value = false }
}
const accrue = () => {
  const c = currentCandidate.value
  if (locked.value || !c || policy.value?.rate_bps == null || !beneficiaryId.value || !entryReason.value.trim()) return
  return run({ kind: 'entry', method: 'POST', path: '/entries', body: { order_id: c.order_id, order_item_id: c.order_item_id, master_id: Number(beneficiaryId.value), expected_order_revision: c.order_revision, expected_policy_revision: policy.value.revision, reason: entryReason.value.trim() } })
}
const toggle = (id: number) => {
  if (locked.value) return
  const e = entries.value.find(item => item.id === id)
  if (!e || !viewEntry(e).canSettle || (selectionMasterId.value != null && e.master_id !== selectionMasterId.value)) return
  selected.value = selected.value.includes(id) ? selected.value.filter(value => value !== id) : [...selected.value, id]
  preview.value = null
  previewError.value = ''
}
const prepareTransfer = async () => {
  if (locked.value || !recipient.value || selectionTotal.value <= 0) return
  const request = generation
  const selection: RewardSelection = { master_id: recipient.value.master_id, entries: selectedEntries.value.map(e => ({ id: e.id, expected_revision: e.revision })), expected_total_minor: selectionTotal.value }
  const snapshot = selectedViews.value.map(entry => ({ ...entry }))
  const masterName = recipient.value.master_name
  previewBusy.value = true; previewError.value = ''
  try {
    const result = await api<RewardPreview>(`${root}/settlements/preview`, { method: 'POST', body: selection, headers: { 'Idempotency-Key': crypto.randomUUID() }, retry: 0, cache: 'no-store' })
    if (request !== generation) return
    if (result.master_id !== selection.master_id || result.total_minor !== selection.expected_total_minor || [...result.entry_ids].sort((a,b) => a-b).join(',') !== selection.entries.map(e => e.id).sort((a,b) => a-b).join(',')) { previewError.value = 'Склад перевірки змінився. Оновіть дані.'; return }
    previewSelection.value = selection; previewViews.value = snapshot; previewMasterName.value = masterName; preview.value = result
  }
  catch (cause) { if (request === generation) previewError.value = rewardError(cause) }
  finally { previewBusy.value = false }
}
const transfer = (actualDate: string, reason: string) => {
  if (command.saved.value) return recover()
  if (!preview.value || !previewSelection.value || !reason.trim() || locked.value) return
  const date = new Date(actualDate)
  if (Number.isNaN(date.getTime()) || date.getTime() > Date.now()) { previewError.value = 'Вкажіть фактичну дату та час у минулому.'; return }
  return run({ kind: 'settlement', method: 'POST', path: '/settlements', body: { ...previewSelection.value, paid_at: date.toISOString(), reason: reason.trim(), manual_payment_confirmed: true } })
}
const review = (reason: string) => {
  if (command.saved.value) return recover()
  const e = entries.value.find(e => e.id === reviewEntry.value?.id)
  if (locked.value || !e || !reason.trim()) return
  return run({ kind: 'review', method: 'POST', path: `/entries/${e.id}/review`, body: { expected_revision: e.revision, needs_review: !e.needs_review, reason: reason.trim() } })
}
const recover = async () => { if (await command.execute(undefined, true)) { notice.value = 'Результат збереженої операції підтверджено.'; reviewEntry.value = null; preview.value = null; await load() } }
const historyDraft = reactive({ from: '', to: '' })
const resetHistory = () => Object.assign(historyDraft, { from: paidFrom.value, to: paidTo.value })
watch([paidFrom, paidTo], resetHistory)
const applyHistory = () => {
  paidFrom.value = historyDraft.from
  paidTo.value = historyDraft.to
  historyPage.value = 1
  void load()
}
</script>
<template>
  <div class="rewards-workspace w-full min-w-0 space-y-4" data-private="true" data-sentry-mask>
    <header class="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2">
      <h1 class="flex min-w-0 items-center gap-2 text-2xl font-semibold">
        <GiftIcon class="h-6 w-6 shrink-0" aria-hidden="true" />
        {{ admin ? 'Винагороди майстрів' : 'Мої продажі та винагорода' }}
      </h1>
      <BaseButton v-if="admin && permitted" variant="neutral" size="sm" class="min-h-11 shrink-0" :disabled="loading || previewBusy || command.busy.value" @click="load">
        <ArrowPathIcon class="h-4 w-4" aria-hidden="true" />Оновити
      </BaseButton>
      <p v-if="admin" class="col-span-2 text-sm text-ui-secondary">Після оплати й видачі товару на касі винагорода нараховується майстру-продавцю автоматично. Виплату підтверджуйте після передачі грошей.</p>
    </header>
    <BaseNotice v-if="!permitted" role="alert" tone="warning">Немає доступу. Керування доступне лише активному адміністратору з правами superuser.</BaseNotice>
    <template v-else>
      <BaseNotice v-if="command.saved.value" role="status" tone="warning"><p>Результат команди «{{ command.saved.value.kind }}» не підтверджено. Нові дії заблоковано. Відновлення перевірить збережений результат або повторить той самий запит без зміни складу та суми.</p><BaseButton variant="primary" size="lg" :loading="command.busy.value" @click="recover">Відновити збережену операцію</BaseButton></BaseNotice>
      <BaseNotice v-if="command.error.value" role="alert" tone="danger">{{ command.error.value }}</BaseNotice>
      <BaseNotice v-if="error" role="alert" tone="danger">{{ error }}</BaseNotice>
      <BaseNotice v-if="notice" role="status" tone="success">{{ notice }}</BaseNotice>
      <RewardPeriodFilter :masters="admin ? masterOptions : undefined" :master-id="masterId" :loading="loading" :from="range.from" :to="range.to" :disabled="locked" @apply="applyRange" />
      <MasterSales v-if="!admin" :entries="entries" :summary="summaries[0]" :loading="loading" />
      <div v-if="admin" class="grid gap-4 lg:grid-cols-2">
        <BaseCard as="section" class="space-y-3">
          <h2 class="font-semibold">Ставка винагороди</h2>
          <BaseLoader v-if="loading" inline label="Завантаження ставки…" />
          <div v-else-if="policy"><BaseBadge :tone="policy.rate_bps ? 'success' : 'warning'">
            {{ policy.rate_bps == null ? 'Ставка не задана' : `Поточна ставка: ${rewardPercent(policy.rate_bps)}` }}
          </BaseBadge></div>
          <BaseNotice v-if="!loading && policy && !policy.rate_bps" tone="warning">Автонарахування вимкнено. Вкажіть ставку понад 0% для нових продажів.</BaseNotice>
          <BaseButton variant="info" :aria-expanded="showPolicy" @click="showPolicy = !showPolicy">Задати або змінити ставку</BaseButton>
          <form v-if="showPolicy" class="space-y-3" @submit.prevent="savePolicy">
            <p class="text-sm text-ui-secondary">Ставка діє для нових нарахувань від суми після знижок. Попередні продажі не перераховуються.</p>
            <BaseCheckbox v-model="unsetRate" :disabled="locked">Прибрати ставку для майбутніх нарахувань</BaseCheckbox>
            <BaseInput v-if="!unsetRate" v-model="rateDraft" label="Ставка, % (0–100)" inputmode="decimal" placeholder="Вкажіть явно" :disabled="locked"
              :error="rateDraft && parseRewardRate(rateDraft) == null ? 'Вкажіть від 0 до 100 з точністю до сотих.' : ''" />
            <BaseInput v-model="policyReason" label="Підстава зміни ставки" required maxlength="1000" :disabled="locked" />
            <BaseButton type="submit" variant="primary" size="lg" :disabled="locked || !policy || !policyReason.trim() || (!unsetRate && parseRewardRate(rateDraft) == null)">Зберегти ставку</BaseButton>
          </form>
        </BaseCard>
        <BaseCard as="section" class="space-y-3">
          <h2 class="font-semibold">Нарахувати за конкретну позицію</h2>
          <p class="text-sm text-ui-secondary">Для попередніх продажів і замовлень без визначеного майстра. Уже нараховані позиції не можна додати повторно.</p>
          <BaseButton variant="neutral" :icon="PlusIcon" :aria-expanded="showEntry" @click="showEntry = !showEntry">Ручне нарахування</BaseButton>
          <template v-if="showEntry">
            <form class="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]" @submit.prevent="findCandidates">
              <BaseInput v-model="orderInput" label="Номер існуючого замовлення" inputmode="numeric" :disabled="locked || candidateBusy" />
              <BaseButton type="submit" variant="neutral" size="lg" :loading="candidateBusy" :disabled="locked || !/^\d+$/.test(orderInput) || Number(orderInput) < 1">Знайти позиції</BaseButton>
            </form>
            <BaseNotice v-if="candidateError" role="alert" tone="danger">{{ candidateError }}</BaseNotice>
            <BaseEmptyState v-else-if="searched && !candidateBusy && !candidates.length" compact title="Немає доступних позицій для нарахування." />
            <form v-if="candidates.length" class="space-y-3" @submit.prevent="accrue">
              <BaseSelect v-model="candidateId" label="Позиція продажу" placeholder="Оберіть позицію" :options="candidateOptions" :disabled="locked" />
              <p v-if="currentCandidate" class="text-sm text-ui-secondary">Продано {{ rewardDate(currentCandidate.sold_at) }}. База після знижок: {{ rewardMoney(currentCandidate.base_minor) }}.</p>
              <MasterSelect v-model="beneficiaryId" label="Майстер-продавець" :masters="masterOptions" :disabled="locked" />
              <BaseInput v-model="entryReason" label="Підстава ручного нарахування" required maxlength="1000" :disabled="locked" />
              <BaseNotice v-if="policy && policy.rate_bps == null" tone="warning">Спочатку задайте ставку для нових нарахувань.</BaseNotice>
              <BaseButton type="submit" variant="primary" size="lg" :disabled="locked || !currentCandidate || !beneficiaryId || !entryReason.trim() || policy?.rate_bps == null">Нарахувати за вибрану позицію</BaseButton>
            </form>
          </template>
        </BaseCard>
      </div>
      <BaseCard v-if="admin && !error" as="section" class="space-y-4">
        <h2 class="font-semibold">Підсумки за датами продажів</h2>
        <RewardDistribution v-if="!loading && summaries.length" :key="masterId" :rows="summaries" :profiles="profiles" />
        <BaseTable caption="Винагороди майстрів за період" min-width="54rem" :loading="loading" :empty="!summaries.length" empty-title="За вибраний період даних немає.">
          <template #head>
            <tr><th>Майстер</th><th>Продажі</th><th>Нараховано</th><th>Передано</th><th>Очікується</th><th>Залишок</th></tr>
          </template>
          <tr v-for="s in summaries" :key="s.master_id">
            <td class="min-w-[15rem]">
              <div class="flex items-center gap-2">
                <MasterProfileAvatar show-name :master-id="s.master_id" :master="profiles.get(s.master_id)" :name="s.master_name" />
                <BaseButton v-if="!masterId" variant="ghost" icon-only size="lg" :icon="FunnelIcon"
                  :aria-label="`Вибрати майстра: ${s.master_name}`" title="Вибрати майстра" :disabled="locked"
                  @click="applyRange(range, String(s.master_id))" />
              </div>
            </td>
            <td>{{ rewardMoney(s.sales_net_minor) }}<span class="block text-xs text-ui-secondary">{{ s.sales_count }} продажів · {{ s.units }} шт.</span></td>
            <td>{{ rewardMoney(s.accrued_minor) }}</td>
            <td>{{ rewardMoney(s.transferred_minor) }}</td>
            <td>{{ rewardMoney(s.pending_minor) }}</td>
            <td>{{ rewardMoney(s.balance_minor) }}<div v-if="s.held_minor"><BaseBadge tone="warning">На розгляді: {{ rewardMoney(s.held_minor) }}</BaseBadge></div></td>
          </tr>
        </BaseTable>
        <p v-if="!loading && summaries.some(s => s.held_minor)" class="text-xs text-ui-secondary">Сума на розгляді входить до залишку. Це не борг і не утримання.</p>
      </BaseCard>
      <section v-if="admin && !error" class="space-y-3">
        <h2 class="font-semibold">Нарахування за товари</h2>
        <BaseNotice v-if="!masterId && entries.length">Відмітьте позиції для виплати. За один раз можна підтвердити виплату одному майстру.</BaseNotice>
        <RewardEntries :entries="loading ? [] : entryViews" :loading="loading" :selected="selected" admin :disabled="locked" :selection-master-id="selectionMasterId" @toggle="toggle" @review="reviewEntry = $event" />
        <BaseCard v-if="(recipient || masterId) && entries.length && !loading" padding="sm" class="space-y-3">
          <MasterProfileAvatar v-if="recipient" show-name :master-id="recipient.master_id" :name="recipient.master_name" :master="profiles.get(recipient.master_id)" />
          <p class="text-sm" aria-live="polite">Обрано: {{ selected.length }} · {{ rewardMoney(selectionTotal) }}</p>
          <BaseButton variant="primary" size="lg" block :icon="CheckCircleIcon" :loading="previewBusy" :disabled="locked || !selected.length || selectionTotal <= 0" @click="prepareTransfer">Перевірити передачу</BaseButton>
          <BaseNotice v-if="previewError" role="alert" tone="danger">{{ previewError }}</BaseNotice>
        </BaseCard>
      </section>
      <div v-if="!error && total > 20" class="flex items-center justify-between gap-2">
        <BaseButton variant="neutral" :disabled="locked || page <= 1" @click="page--; load()">Назад</BaseButton>
        <span class="text-sm">{{ page }} / {{ Math.ceil(total / 20) }}</span>
        <BaseButton variant="neutral" :disabled="locked || page * 20 >= total" @click="page++; load()">Далі</BaseButton>
      </div>
      <section class="space-y-3">
        <BaseFilterPanel
          v-if="admin" aria-label="Дати передачі" mobile-title="Дати передачі" mobile-trigger-label="Дати передачі"
          :loading="loading" :disabled="locked" :active="!!(paidFrom || paidTo)"
          :apply-disabled="!!historyDraft.from && !!historyDraft.to && historyDraft.from > historyDraft.to"
          @open="resetHistory" @apply="applyHistory" @clear="historyDraft.from = ''; historyDraft.to = ''"
        >
          <BaseFilterPeriod class="col-span-full" v-model:date-from="historyDraft.from" v-model:date-to="historyDraft.to" />
          <BaseInput v-model="historyDraft.from" type="date" label="Передачі з">
            <template #icon><CalendarDaysIcon class="h-4 w-4" aria-hidden="true" /></template>
          </BaseInput>
          <BaseInput v-model="historyDraft.to" type="date" label="Передачі до">
            <template #icon><CalendarDaysIcon class="h-4 w-4" aria-hidden="true" /></template>
          </BaseInput>
        </BaseFilterPanel>
        <RewardSettlementHistory v-if="admin && !error" :loading="loading" :settlements="loading ? [] : historyViews" />
        <div v-else-if="!admin" class="space-y-3">
          <h2 id="reward-transfers" class="text-lg font-semibold">Передані винагороди</h2>
          <BaseTable caption="Передані винагороди" dense min-width="0" wrapper-class="!rounded-2xl [&_.base-table__mobile-hint]:!hidden">
              <template #head><tr class="text-xs"><th scope="col">Дата</th><th scope="col">Передача</th><th scope="col" class="!text-right">Сума</th></tr></template>
                <tr v-for="item in historyViews" :key="item.id">
                  <td>{{ rewardDate(item.handedAt) }}</td>
                  <td>#{{ item.id }}</td>
                  <td class="whitespace-nowrap font-semibold tabular-nums !text-right text-ui-primary">{{ rewardMoney(item.amountMinor) }}</td>
                </tr>
                <tr v-if="!historyViews.length"><td colspan="3" class="text-ui-secondary">{{ loading ? 'Завантаження…' : 'За вибраний період передач немає.' }}</td></tr>
          </BaseTable>
        </div><div v-if="!error && historyTotal > 20" class="flex flex-col sm:flex-row justify-between gap-2"><BaseButton variant="neutral" size="lg" :disabled="locked || historyPage <= 1" @click="historyPage--; load()">Попередні передачі</BaseButton><BaseButton variant="neutral" size="lg" :disabled="locked || historyPage * 20 >= historyTotal" @click="historyPage++; load()">Наступні передачі</BaseButton></div></section>
      <template v-if="admin">
      <RewardTransferForm v-if="preview" :profile="profiles.get(preview.master_id)" :master-id="preview.master_id" :entries="previewViews" :master-name="previewMasterName" :amount-minor="preview.total_minor" :pending="command.busy.value" :recoverable="!!command.saved.value" :error="previewError || command.error.value" @close="preview = null" @confirm="transfer" />
      <RewardReviewForm :entry="reviewEntry" :pending="command.busy.value" :recoverable="!!command.saved.value" :error="command.error.value" @close="reviewEntry = null" @confirm="review" /></template>
    </template>
  </div>
</template>
<style scoped>
.rewards-workspace :deep(input:not([type='checkbox'])) { font-size: 16px; }
</style>
