<script setup lang='ts'>
import { inventoryBalanceEvent } from '~/utils/inventory'
import type { BalanceEntry as Entry } from '~/utils/modal-registry'
import TrashIcon from '~/components/TrashIcon.vue'
import { ArrowDownRightIcon, ArrowUpRightIcon, ArrowsRightLeftIcon, ArrowsUpDownIcon, CalendarDaysIcon, FunnelIcon, PencilIcon, PlusIcon } from '@heroicons/vue/24/outline'
import { canAccessShopBalance } from '~/utils/shopBalanceAccess'

definePageMeta({
  middleware: () => {
    if (!canAccessShopBalance(useAuthStore().user)) return navigateTo('/dashboard')
  },
})
useHead({ title: 'Загальний баланс' })
useSeoMeta({ robots: 'noindex, nofollow, noarchive' })

type Kind = 'income' | 'expense'
type Totals = Record<Kind, bigint>

const timeZone = 'Europe/Kyiv'
const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
const currencyFormat = new Intl.NumberFormat('uk-UA', { style: 'currency', currency: 'UAH' })
const monthPattern = /^20\d{2}-(0[1-9]|1[0-2])$/
const api = useApi()
const lifetime = new AbortController()

const auth = useAuthStore()
const granted = ref(false)
const view = ref<string | number>('journal')
const views = computed(() => [
  { value: 'journal', label: 'Журнал' },
  { value: 'sales', label: 'Продажі товарів', disabled: !granted.value },
])
const modal = useModal()
const confirm = useConfirm()
let journal = new AbortController()
const editingId = ref<string | null>(null)
const loading = ref(false)
const saving = ref(false)
const loadError = ref('')
const formError = ref('')
const notice = ref('')
const month = ref(dayFormat.format(new Date()).slice(0, 7))
const comparison = ref('')
const day = ref('')
const filterKind = ref('')
const sort = ref('newest')
const filterValues = () => ({
  month: month.value, comparison: comparison.value, day: day.value, kind: filterKind.value, sort: sort.value,
})
const draft = reactive(filterValues())
function applyFilters() {
  const periodsChanged = month.value !== draft.month || comparison.value !== draft.comparison
  month.value = draft.month
  comparison.value = draft.comparison
  day.value = draft.day
  filterKind.value = draft.kind
  sort.value = draft.sort
  if (periodsChanged) return loadEntries()
}
const isIncome = ref(false)
const description = ref('')
const entryDate = ref('')
const amount = ref<string | number | null>('')
const deleting = ref(false)
const compactDateFormat = new Intl.DateTimeFormat('uk-UA', { timeZone, day: '2-digit', month: '2-digit' })
const records = shallowRef<Record<string, Entry[]>>({})
const pendingIds = new Map<string, string>()
let loadVersion = 0

const entriesPath = '/backoffice/shop-balance/entries'
const entries = computed(() => (records.value[month.value] ?? []).map(entry => ({
  ...entry,
  day: effectiveDate(entry),
})))
const visibleEntries = computed(() => {
  const selected = entries.value.filter(entry =>
    (!day.value || entry.day === day.value)
    && (!filterKind.value || entry.kind === filterKind.value),
  )
  return sort.value === 'oldest' ? selected.reverse() : selected
})
const days = computed(() => {
  if (!monthPattern.test(draft.month)) return []
  const rows = records.value[draft.month]
  if (rows) return [...new Set(rows.map(effectiveDate))]
  const year = Number(draft.month.slice(0, 4))
  const month = Number(draft.month.slice(5, 7))
  const count = new Date(year, month, 0).getDate()
  return Array.from({ length: count }, (_, index) => draft.month + '-' + String(index + 1).padStart(2, '0'))
})
const monthlyTotals = computed(() => Object.entries(records.value).map(([period, rows]) => {
  const totals: Totals = { income: BigInt(0), expense: BigInt(0) }
  for (const row of rows) totals[row.kind] += BigInt(row.amount_minor)
  return [period, totals] as const
}))

function netTone({ income, expense }: Totals) {
  if (income > expense) return 'balance-income'
  if (income < expense) return 'balance-expense'
}

function money(minor: number | bigint) {
  const value = BigInt(minor)
  const absolute = value < BigInt(0) ? -value : value
  const cents = String(absolute % BigInt(100)).padStart(2, '0')
  return (value < BigInt(0) ? '−' : '') + currencyFormat.formatToParts(absolute / BigInt(100))
    .map(part => part.type === 'fraction' ? cents : part.value).join('')
}

function request<T>(options: Parameters<typeof api>[1], path = entriesPath) {
  return api<T>(path, {
    signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(15000)]),
    retry: 0,
    ...options,
  })
}

function statusCode(error: unknown) {
  return (error as { response?: Response } | null)?.response?.status
}

function effectiveDate(entry: Entry) {
  return entry.entry_date ?? dayFormat.format(new Date(entry.created_at))
}

function clearDraft() {
  editingId.value = null
  entryDate.value = dayFormat.format(new Date())
  isIncome.value = false
  description.value = ''
  amount.value = ''
  formError.value = ''
}

function openEntryForm(entry?: Entry) {
  clearDraft()
  if (entry) {
    editingId.value = entry.id
    entryDate.value = effectiveDate(entry)
    isIncome.value = entry.kind === 'income'
    description.value = entry.description
    amount.value = (entry.amount_minor / 100).toFixed(2)
  }
  const form = reactive({ editingId, isIncome, entryDate, description, amount, formError, saving, loading })
  void modal.open('balance.form', { draft: form }, { signal: journal.signal, beforeResolve: saveEntry })
}

async function showEntry(entry: Entry) {
  const signal = journal.signal
  const action = await modal.open('balance.details', reactive({
    entry,
    busy: computed(() => loading.value || saving.value || deleting.value),
  }), { signal })
  if (signal.aborted) return
  if (action === 'edit') openEntryForm(entry)
  if (action === 'delete') confirmDeletion(entry)
}

function clearJournal() {
  journal.abort()
  journal = new AbortController()
  confirm.cancel()
  deleting.value = false
  ++loadVersion
  records.value = {}
  view.value = 'journal'
  granted.value = false
  loading.value = false
  saving.value = false
  loadError.value = ''
  notice.value = ''
  day.value = ''
  pendingIds.clear()
  clearDraft()
}

function handleAccessError(error: unknown) {
  const status = statusCode(error)
  if (status !== 401 && status !== 403) return false
  clearJournal()
  loadError.value = status === 403 ? 'Доступ до загального балансу закрито.' : 'Сеанс завершився. Увійдіть знову.'
  return true
}

async function loadEntries() {
  if (!canAccessShopBalance(auth.user) || !auth.isAuthenticated) return
  const version = ++loadVersion
  records.value = {}
  loadError.value = ''
  loading.value = false
  const periods = [...new Set([month.value, comparison.value].filter(Boolean))]
  if (!month.value || periods.some(period => !monthPattern.test(period))) {
    loadError.value = 'Виберіть місяць у межах 2000–2099 років.'
    return
  }

  loading.value = true
  try {
    const results = await Promise.all(periods.map(async period => [
      period,
      await request<Entry[]>({
        query: { month: period },
      }).catch((error: unknown) => {
        if (version === loadVersion && !lifetime.signal.aborted) handleAccessError(error)
        throw error
      }),
    ] as const))
    if (version !== loadVersion || lifetime.signal.aborted) return
    records.value = Object.fromEntries(results)
    granted.value = true
  } catch {
    if (lifetime.signal.aborted) return
    if (version === loadVersion) loadError.value = 'Не вдалося завантажити журнал.'
  } finally {
    if (version === loadVersion) loading.value = false
  }
}

async function saveEntry() {
  if (!canAccessShopBalance(auth.user) || !auth.isAuthenticated || saving.value || loading.value || !granted.value) return false
  const adminId = auth.user?.id
  formError.value = ''
  notice.value = ''
  const text = description.value.trim()
  const decimal = /^(\d{1,10})(?:[,.](\d{1,2}))?$/.exec(String(amount.value ?? '').trim())
  const minor = decimal ? Number(decimal[1]) * 100 + Number((decimal[2] ?? '').padEnd(2, '0')) : 0
  if (!text || [...text].length > 1000) {
    formError.value = 'Введіть опис довжиною від 1 до 1000 символів.'
    return false
  }
  if (minor < 1 || minor > 999_999_999_999) {
    formError.value = 'Введіть суму від 0,01 до 9 999 999 999,99 грн, до двох знаків після коми.'
    return false
  }

  if (!/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(entryDate.value)) {
    formError.value = 'Виберіть дату операції у межах 2000–2099 років.'
    return false
  }

  const payload = { kind: isIncome.value ? 'income' : 'expense', description: text, amount_minor: minor, entry_date: entryDate.value }
  const editId = editingId.value
  const key = editId ? null : JSON.stringify(payload)
  const id = key === null ? editId : (pendingIds.get(key) ?? crypto.randomUUID())
  if (key !== null && id !== null) pendingIds.set(key, id)
  saving.value = true
  try {
    const entry = await request<Entry>({
      method: editId ? 'PATCH' : 'POST',
      body: editId ? payload : { id, ...payload },
    }, editId ? `${entriesPath}/${encodeURIComponent(editId)}` : entriesPath)
    if (auth.user?.id !== adminId || !canAccessShopBalance(auth.user) || lifetime.signal.aborted) return false
    if (key !== null) pendingIds.delete(key)
    clearDraft()
    notice.value = editId ? 'Запис оновлено.' : 'Запис збережено.'
    month.value = effectiveDate(entry).slice(0, 7)
    day.value = ''
    filterKind.value = ''
    Object.assign(draft, filterValues())
    await loadEntries()
    return true
  } catch (error) {
    if (auth.user?.id !== adminId || !canAccessShopBalance(auth.user) || lifetime.signal.aborted || handleAccessError(error)) return false
    if (statusCode(error) === 409) {
      if (key !== null) pendingIds.delete(key)
      formError.value = 'Конфлікт запису. Перевірте журнал і спробуйте ще раз.'
    } else if (editId && statusCode(error) === 404) {
      formError.value = 'Запис не знайдено або редагування ще недоступне.'
    } else {
      formError.value = 'Не вдалося підтвердити збереження. Спробуйте ще раз.'
    }
    return false
  } finally {
    if (auth.user?.id === adminId) saving.value = false
  }
}

function confirmDeletion(entry: Entry) {
  void confirm({
    title: 'Видалити запис?',
    message: entry.description,
    confirmLabel: 'Видалити',
    destructive: true,
    onConfirm: () => deleteEntry(entry, journal.signal),
  })
}

async function deleteEntry(entry: Entry, signal: AbortSignal) {
  if (signal.aborted || deleting.value || saving.value || !granted.value || !canAccessShopBalance(auth.user)) return false
  deleting.value = true
  notice.value = ''
  try {
    await request({ method: 'DELETE' }, `${entriesPath}/${encodeURIComponent(entry.id)}`)
    if (signal.aborted || lifetime.signal.aborted) return
    notice.value = 'Запис видалено.'
    await loadEntries()
  } catch (error) {
    if (signal.aborted || lifetime.signal.aborted || handleAccessError(error)) return
    return [404, 405, 501].includes(statusCode(error) ?? 0)
      ? 'Запис не знайдено або видалення ще недоступне.'
      : 'Не вдалося видалити запис. Спробуйте ще раз.'
  } finally {
    if (!signal.aborted) deleting.value = false
  }
}

watch([() => auth.user?.id, () => canAccessShopBalance(auth.user)], () => {
  clearJournal()
  void loadEntries()
}, { flush: 'sync' })

const inventoryRevision = ref(0)
onMounted(() => {
  void loadEntries()
  window.addEventListener('storage', event => {
    if (event.key !== inventoryBalanceEvent) return
    inventoryRevision.value++
    void loadEntries()
  }, { signal: lifetime.signal })
})

onScopeDispose(() => {
  lifetime.abort()
  clearJournal()
})
</script>

<template>
  <div v-if="canAccessShopBalance(auth.user)" class="space-y-3 sm:space-y-4">
    <BaseTabs v-model="view" :tabs="views" aria-label="Загальний баланс" v-slot="{ panelId, tabId }">
      <div :id="panelId" role="tabpanel" :aria-labelledby="tabId" class="mt-3 min-w-0 space-y-3">
        <StatisticsProductSales :inventory-revision="inventoryRevision" v-if="view === 'sales' && granted" :key="auth.user?.id" @denied="handleAccessError" />
        <template v-else>
    <div class="grid grid-cols-2 gap-2 md:grid-cols-1 md:gap-3">
      <header class="contents md:flex md:flex-wrap md:items-center md:justify-between md:gap-3">
        <h1 class="col-span-2 text-lg font-semibold sm:text-2xl">Загальний баланс</h1>
        <BaseButton v-if="granted" variant="primary" size="sm" class="h-11 w-full min-w-0 px-2 md:h-auto md:w-auto md:px-3" :disabled="loading || saving" @click="openEntryForm()">
          <PlusIcon class="h-4 w-4" aria-hidden="true" />
          Додати запис
        </BaseButton>
      </header>

      <BaseFilterPanel
        v-if="granted"
        class="min-w-0 [&_.base-filter-panel__mobile-trigger]:!h-11 [&_.base-filter-panel__mobile-trigger]:!min-h-11 [&_.base-filter-panel__mobile-trigger]:!w-full [&_.base-filter-panel__mobile-trigger]:!px-2 [&_.base-filter-panel__mobile-status]:hidden"
        fields-class="filter-columns-fluid"
        aria-label="Фільтри загального балансу"
        mobile-title="Фільтри загального балансу"
        :loading="loading"
        :disabled="saving"
        :apply-disabled="!monthPattern.test(draft.month)"
        :active-count="[month !== dayFormat.format(new Date()).slice(0, 7), comparison, day, filterKind, sort !== 'newest'].filter(Boolean).length"
        :show-clear="false"
        @open="Object.assign(draft, filterValues())"
        @apply="applyFilters"
      >
        <BaseCalendar :model-value="draft.month" label="Місяць журналу" menu-class="min-w-56" mode="month" placeholder="Оберіть місяць" input-class="base-control w-full py-2 pr-1 text-xs sm:text-sm" min="2000-01" max="2099-12" :disabled="saving"
          @update:model-value="draft.month = String($event ?? ''); draft.day = ''" />
        <BaseCalendar :model-value="draft.comparison" label="Порівняння" menu-class="right-0 min-w-56" mode="month" placeholder="Оберіть місяць" input-class="base-control w-full py-2 pr-1 text-xs sm:text-sm" min="2000-01" max="2099-12" :disabled="saving"
          @update:model-value="draft.comparison = String($event ?? '')" />
        <BaseButton v-if="draft.comparison" type="button" variant="outline" size="sm" :disabled="saving" @click="draft.comparison = ''">
          Прибрати порівняння
        </BaseButton>
        <BaseSelect return-focus-on-tab menu-class="z-[310]" :model-value="draft.day" @update:model-value="draft.day = String($event ?? '')" label="День" :options="[{ value: '', label: 'Усі дні' }, ...days.map(value => ({ value, label: value }))]">
          <template #icon><CalendarDaysIcon class="h-4 w-4" aria-hidden="true" /></template>
        </BaseSelect>
        <BaseSelect return-focus-on-tab menu-class="z-[310]" :model-value="draft.kind" @update:model-value="draft.kind = String($event ?? '')" label="Тип" :options="[
          { value: '', label: 'Усі типи' },
          { value: 'income', label: 'Дохід' }, { value: 'expense', label: 'Витрата' },
        ]">
          <template #icon><FunnelIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
        </BaseSelect>
        <BaseSelect return-focus-on-tab menu-class="z-[310]" :model-value="draft.sort" @update:model-value="draft.sort = String($event ?? '')" label="Сортування" :options="[
          { value: 'newest', label: 'Спочатку нові' }, { value: 'oldest', label: 'Спочатку старі' },
        ]">
          <template #icon><ArrowsUpDownIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
        </BaseSelect>
      </BaseFilterPanel>
    </div>

    <p v-if="notice" role="status">{{ notice }}</p>

    <div class="space-y-3">
      <p v-if="loading" role="status">Завантажуємо журнал…</p>
      <div v-else-if="loadError" class="space-y-3">
        <p role="alert">{{ loadError }}</p>
        <BaseButton variant="outline" @click="loadEntries">Оновити журнал</BaseButton>
      </div>

      <template v-else-if="granted">
        <BalanceMovement v-if="visibleEntries.length" :key="[month, day, filterKind].join('-')"
          :entries="visibleEntries" :month="month" :day="day" :kind="filterKind" :money="money" />
        <BaseCard as="section" padding="sm" class="space-y-2">
          <h2 class="text-base font-semibold">Історія записів</h2>
          <BaseTable
            caption="Історія записів"
            :empty="!visibleEntries.length"
            empty-title="За вибраними умовами записів немає"
            min-width="0"
            table-class="table-fixed balance-history"
            wrapper-class="balance-history-wrapper"
            dense
          >
            <template #head>
              <tr>
                <th scope="col" class="w-[15%] sm:w-[19%]">Дата</th>
                <th scope="col" class="w-[10%] sm:w-[13%]">Тип</th>
                <th scope="col">Опис</th>
                <th scope="col" class="balance-amount w-[27%] sm:w-[18%]">Сума</th>
                <th scope="col" class="hidden w-[20%] sm:table-cell">Автор</th>
                <th scope="col" class="w-[4.5rem] sm:w-24"><span class="sr-only sm:not-sr-only">Дії</span></th>
              </tr>
            </template>
            <tr v-for="entry in visibleEntries" :key="entry.id">
              <td class="whitespace-nowrap">
                <time :datetime="entry.day">
                  <span class="sm:hidden">{{ compactDateFormat.format(new Date(entry.day + 'T12:00:00Z')) }}</span>
                  <span class="hidden sm:inline">{{ entry.day }}</span>
                </time>
              </td>
              <td class="whitespace-nowrap">
                <span class="inline-flex items-center gap-1.5 font-medium" :class="entry.kind === 'income' ? 'balance-income' : 'balance-expense'">
                  <component :is="entry.kind === 'income' ? ArrowUpRightIcon : ArrowDownRightIcon" class="h-4 w-4" aria-hidden="true" />
                  <span class="sr-only sm:not-sr-only">{{ entry.kind === 'income' ? 'Дохід' : 'Витрата' }}</span>
                </span>
              </td>
              <td>
                <BaseButton
                  class="block w-full min-w-0 truncate text-left underline decoration-dotted underline-offset-2"
                  aria-haspopup="dialog"
                  @click="showEntry(entry)"
                >
                  {{ entry.description }}
                </BaseButton>
              </td>
              <td class="balance-amount break-words tabular-nums">
                {{ money(entry.kind === 'income' ? entry.amount_minor : -entry.amount_minor) }}
              </td>
              <td class="hidden break-all sm:table-cell">{{ entry.author_email }}</td>
              <td>
                <NuxtLink v-if="entry.receipt_id" class="underline" :to="`/inventory/receiving?id=${entry.receipt_id}`">№{{ entry.receipt_id }}</NuxtLink>
                <div v-else class="flex justify-end gap-1">
                  <BaseButton variant="icon" class="!h-7 !w-7 shrink-0 !rounded-full" :disabled="saving || deleting" aria-label="Редагувати запис" title="Редагувати" @click="openEntryForm(entry)">
                    <PencilIcon class="h-4 w-4" aria-hidden="true" />
                  </BaseButton>
                  <BaseButton variant="danger-icon" class="!h-7 !w-7 shrink-0 !rounded-full" :disabled="saving || deleting" aria-label="Видалити запис" title="Видалити" @click="confirmDeletion(entry)">
                    <TrashIcon class="h-4 w-4" aria-hidden="true" />
                  </BaseButton>
                </div>
              </td>
            </tr>
          </BaseTable>
        </BaseCard>

        <section aria-labelledby="monthly-balance-title" class="space-y-2">
          <h2 id="monthly-balance-title" class="text-base font-semibold">Підсумки за місяцями</h2>
          <BaseEmptyState v-if="!monthlyTotals.length" compact title="За цей період записів немає" />
          <div v-else class="space-y-4">
            <article v-for="[period, totals] in monthlyTotals" :key="period" class="space-y-2">
              <h3 class="flex items-center gap-2 text-sm font-semibold text-ui-primary">
                <CalendarDaysIcon class="h-4 w-4 text-ui-muted" aria-hidden="true" />
                {{ period }}
              </h3>
              <dl class="balance-month-grid grid grid-cols-2 gap-2 sm:grid-cols-3">
                <BaseCard padding="sm" class="balance-month-card balance-month-card--income">
                  <span class="balance-month-icon"><ArrowUpRightIcon class="h-5 w-5" aria-hidden="true" /></span>
                  <div class="w-full min-w-0">
                    <dt class="text-xs text-ui-secondary">Доходи</dt>
                    <dd class="mt-1 break-words font-semibold tabular-nums sm:text-lg">{{ money(totals.income) }}</dd>
                  </div>
                </BaseCard>
                <BaseCard padding="sm" class="balance-month-card balance-month-card--expense">
                  <span class="balance-month-icon"><ArrowDownRightIcon class="h-5 w-5" aria-hidden="true" /></span>
                  <div class="w-full min-w-0">
                    <dt class="text-xs text-ui-secondary">Витрати</dt>
                    <dd class="mt-1 break-words font-semibold tabular-nums sm:text-lg">{{ money(totals.expense) }}</dd>
                  </div>
                </BaseCard>
                <BaseCard padding="sm" class="balance-month-card balance-month-card--net">
                  <span class="balance-month-icon"><ArrowsRightLeftIcon class="h-5 w-5" aria-hidden="true" /></span>
                  <div class="w-full min-w-0">
                    <dt class="text-xs text-ui-secondary">Різниця</dt>
                    <dd class="mt-1 break-words font-semibold tabular-nums sm:text-lg" :class="netTone(totals)">{{ money(totals.income - totals.expense) }}</dd>
                  </div>
                </BaseCard>
              </dl>
            </article>
          </div>
        </section>
      </template>
    </div>
        </template>
      </div>
    </BaseTabs>
  </div>
</template>

<style scoped>
:deep(.balance-history-wrapper .base-table__mobile-hint) { display: none; }
:deep(.balance-history-wrapper .base-table__scroll) { scrollbar-gutter: auto; }
:deep(.balance-history) :is(th, td).balance-amount { text-align: right; }

@media (max-width: 639px) {
  :deep(.balance-history-wrapper .balance-history) :is(th, td) { padding: .375rem .25rem; font-size: .75rem; }
}
.balance-month-grid { max-width: 34rem; }
.balance-month-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  align-items: flex-start;
  gap: .75rem;
  min-width: 0;
  max-width: 11rem;
  aspect-ratio: 1;
  background-image: linear-gradient(155deg, var(--month-tint), transparent 82%);
}
.balance-month-card--income { --month-tint: var(--bo-success-surface); --month-icon: var(--bo-success-text); }
.balance-month-card--expense { --month-tint: var(--bo-danger-surface); --month-icon: var(--bo-danger-text); }
.balance-month-card--net { --month-tint: var(--bo-info-surface); --month-icon: var(--bo-info-text); }
.balance-month-icon {
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: .75rem;
  background: var(--month-tint);
  color: var(--month-icon);
}

.balance-income { color: var(--bo-success-text); }
.balance-expense { color: var(--bo-danger-text); }
</style>
