<script setup lang="ts">
import { salesMoney as money } from '~/utils/productSales'

type Cost = { scheduled?: boolean, key: string, label: string, amount: number, currency: string, day: string, order_id: number | null }
type Plan = { id: number, label: string, annual: boolean, currency: string, expected_minor: number, first_due: string }
type Schedule = { items: Cost[], plans: Plan[], external_rewards: boolean }
const props = defineProps<{ month: string }>()
const emit = defineEmits<{ changed: [], denied: [error: unknown] }>()
const api = useApi()
const confirm = useConfirm()
const path = '/backoffice/shop-balance/expenses'
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv' }).format(new Date())
const result = ref<Schedule>()
const busy = ref(false)
const message = ref('')
const selected = ref('')
const paid = ref(today)
const actual = ref<string | number | null>('')
const plan = reactive({ label: '', first_due: today, amount: '' as string | number | null, annual: false })
const repeat = ref(false)
const lifetime = new AbortController()
onScopeDispose(() => lifetime.abort())

function minor(input: unknown) {
  const match = /^(\d{1,10})(?:[.,](\d{1,2}))?$/.exec(String(input).trim())
  return match ? Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0')) : 0
}
function select(item: Cost) {
  selected.value = selected.value === item.key ? '' : item.key
  paid.value = today
  actual.value = item.currency === 'UAH' ? (item.amount / 100).toFixed(2) : ''
  message.value = ''
}
async function run(action?: () => Promise<unknown>) {
  if (busy.value || lifetime.signal.aborted) return false
  busy.value = true
  message.value = ''
  try {
    if (action) {
      await action()
      selected.value = ''
      message.value = 'Збережено. Можливі збіги перевірте у звірці за місяць оплати.'
      emit('changed')
    }
    const data = await api<Schedule>(path, { query: { month: props.month }, retry: 0, signal: lifetime.signal })
    if (Array.isArray(data?.items) && Array.isArray(data.plans)) result.value = data
    return true
  } catch (error) {
    if (!lifetime.signal.aborted) {
      emit('denied', error)
      message.value = 'Перевірте дані й оновіть список. Операцію могли вже врахувати.'
    }
    return false
  } finally { busy.value = false }
}
function record(item: Cost) {
  const amount = minor(actual.value)
  if (!amount || !paid.value || paid.value > today) {
    message.value = 'Перевірте суму та дату платежу.'
    return
  }
  const body = { key: item.key, day: item.day, amount, paid: paid.value, ...(repeat.value ? { repeat: true } : {}) }
  void confirm({
    title: item.scheduled ? 'Уточнити витрату за цей період?' : repeat.value ? 'Записати оплату й повторювати щомісяця?' : 'Підтвердити вже здійснену оплату?',
    message: [item.label, paid.value, money(amount), 'Гроші не переказуються.'].join(' · '),
    confirmLabel: item.scheduled ? 'Уточнити суму' : 'Записати витрату',
    onConfirm: async () => { await run(() => api(path + '/paid', { method: 'POST', body, retry: 0 })); return true },
  })
}
async function addPlan() {
  const expected_minor = minor(plan.amount)
  if (!expected_minor || plan.label.trim().length < 2 || !plan.first_due) {
    message.value = 'Перевірте назву, дату й суму.'
    return
  }
  const body = { label: plan.label.trim(), annual: plan.annual,
    first_due: plan.first_due, expected_minor }
  if (await run(() => api(path + '/plans', { method: 'POST', body, retry: 0 }))) {
    Object.assign(plan, { label: '', amount: '', annual: false, first_due: today })
  }
}
function stop(p: Plan) {
  void confirm({ title: 'Зупинити планування?', message: p.label + ' · Усі записи до сьогодні включно залишаться. Підписка у постачальника діятиме далі.',
    confirmLabel: 'Зупинити планування',
    onConfirm: async () => { await run(() => api(path + '/plans/' + p.id, { method: 'DELETE', retry: 0 })); return true },
  })
}
onMounted(() => run())
</script>

<template>
  <BaseCard padding="sm">
    <details class="space-y-3">
      <summary class="cursor-pointer font-semibold">Виплати й підписки · {{ month }} · {{ result?.items.filter(i => !i.scheduled).length ?? '…' }}</summary>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm text-ui-secondary">Фіксовані витрати додаються за графіком. Решту оплат підтвердіть вручну. Для SMS врахуйте лише використані кошти, без повторного обліку поповнень.</p>
        <BaseButton size="sm" variant="outline" :disabled="busy" @click="run()">Оновити</BaseButton>
      </div>
      <p v-if="message" role="status" class="text-sm">{{ message }}</p>
      <template v-if="result">
        <p class="text-sm">{{ result.external_rewards ? 'Виплати надходять із журналу майстрів.' : 'Майстрам нараховується 10% за косметику після знижок. Виплати згруповано за продажами.' }}</p>
        <div v-for="item in result.items" :key="item.key" class="space-y-3 border-t border-ui pt-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <NuxtLink v-if="item.order_id" :to="`/orders/${item.order_id}`" class="underline">{{ item.label }}</NuxtLink>
              <span v-else>{{ item.label }}</span>
              <span v-if="item.scheduled" class="text-xs"> · За графіком</span>
              <p class="text-sm text-ui-secondary">{{ item.day }} · {{ (item.amount / 100).toFixed(2) }} {{ item.currency }}</p>
            </div>
            <BaseButton size="sm" variant="outline" :disabled="busy" @click="select(item)">{{ selected === item.key ? 'Закрити' : item.scheduled ? 'Уточнити суму' : 'Уже оплачено' }}</BaseButton>
          </div>
          <form v-if="selected === item.key" class="grid items-end gap-3 sm:grid-cols-3" @submit.prevent="record(item)">
            <BaseCalendar v-model="paid" label="Дата оплати" :max="today" required />
            <BaseInput v-model="actual" inputmode="decimal" label="Фактично, грн" :disabled="!!item.order_id" required />
            <BaseButton type="submit" variant="primary" :disabled="busy">{{ item.scheduled ? 'Уточнити суму' : 'Записати витрату' }}</BaseButton>
            <BaseCheckbox v-if="item.key.startsWith('plan/') && (item.currency !== 'UAH' || !item.amount)" v-model="repeat" class="sm:col-span-3" label="Повторювати цю суму щомісяця в день оплати (оберіть дату в цьому місяці)" />
          </form>
        </div>
        <details class="space-y-3 border-t border-ui pt-3">
          <summary class="cursor-pointer">Регулярні платежі · {{ result.plans.length }}</summary>
          <p class="text-sm text-ui-secondary">Записи за графіком не підтверджують списання з картки. Суму можна уточнити окремо за кожен місяць.</p>
          <div v-for="p in result.plans" :key="p.id" class="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{{ p.label }} · {{ (p.expected_minor / 100).toFixed(2) }} {{ p.currency }} · {{ p.annual ? 'щороку' : 'щомісяця' }} з {{ p.first_due }}</span>
            <BaseButton variant="outline" size="sm" :disabled="busy" @click="stop(p)">Зупинити</BaseButton>
          </div>
          <form class="grid gap-3 sm:grid-cols-2" @submit.prevent="addPlan">
            <BaseInput v-model="plan.label" required label="Назва підписки" placeholder="Checkbox" />
            <BaseInput v-model="plan.amount" required inputmode="decimal" label="Фіксована сума, грн" />
            <BaseCalendar v-model="plan.first_due" required label="Перша оплата" />
            <BaseCheckbox v-model="plan.annual" label="Щороку замість щомісяця" />
            <BaseButton type="submit" variant="primary" :disabled="busy">Додати підписку</BaseButton>
          </form>
        </details>
      </template>
    </details>
  </BaseCard>
</template>
