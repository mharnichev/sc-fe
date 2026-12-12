import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from 'typescript-test-api'

const require = createRequire(import.meta.url)
const vue = createRequire(require.resolve('nuxt/package.json'))('vue')
const source = readFileSync(new URL('../components/orders/OrderShopMonoCancellation.vue', import.meta.url), 'utf8')
  .split('<script setup lang="ts">')[1].split('</script>')[0].replace(/^import .*\n/gm, '')
const dialogSource = readFileSync(new URL('../components/modals/commerce/useCommerceDialog.ts', import.meta.url), 'utf8')
  .replace(/^import .*\n/gm, '').replace(/^export /gm, '')
const js = ts.transpileModule(dialogSource + '\n' + source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText

function setup(t, { archived = false, permitted = true, revision = 7, reject, orderPatch, responsePatch } = {}) {
  const order = vue.reactive({
    id: 42, revision: 7, channel: 'shop', payment_method: 'onlineCard', payment_status: 'unpaid',
    archived, status: archived ? 'cancelled' : 'pending', ...orderPatch,
  })
  const auth = vue.reactive({ user: { id: 12, can_manage_fiscal_settings: permitted }, sessionRevision: 0 })
  const requests = [], events = [], dialogs = []
  const modal = {
    open(key, props, { signal }) {
      dialogs.push({ key, props, signal })
      return new Promise(resolve => signal.addEventListener('abort', () => resolve(), { once: true }))
    },
  }
  const context = {
    ...vue, AbortController, onMounted: fn => fn(), useModalStore: () => modal, defineProps: () => ({ order }), defineEmits: () => (...args) => events.push(args),
    useAuthStore: () => auth, salesErrorDetail: cause => cause,
    useApi: settings => async (path, options) => {
      requests.push({ path, options, settings })
      if (options.method !== 'POST') return {
        order_id: 42, revision, order_status: order.status,
        status: archived ? 'cancelled' : 'reconciliation_required', reason: 'invoice_reconciliation_required',
      }
      if (reject) throw reject
      return { order_id: 42, order_status: 'cancelled', invoice_status: 'deactivated', ...responsePatch }
    },
  }
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  scope.run(() => runInNewContext(js + '\nMonoContent.setup({ dialogLabel: label.value }, { slots: {}, emit() {} }); globalThis.view = { action, MonoDialog, outcome, confirmation, submit, commerceContent };', context))
  const view = context.view
  const confirm = () => { void view.MonoDialog.show(order.id); return view.submit() }
  return { ...view, confirm, requests, events, auth, dialogs }
}

for (const archived of [false, true]) {
  test(archived ? 'archive only closes the bank invoice' : 'active unpaid order uses the reserve-aware cancellation', async t => {
    const view = setup(t, { archived, orderPatch: { payment_status: archived ? 'legacy_unknown' : 'failed' } })
    await view.submit()
    assert.equal(view.requests.length, 0)
    await Promise.all([view.confirm(), view.submit()])
    assert.equal(view.dialogs.length, 1)
    assert.equal(view.dialogs[0].key, 'order.monoCancel')
    assert.equal(view.dialogs[0].props.identity, 42)
    assert.equal(view.dialogs[0].signal.aborted, true)
    assert.equal(view.MonoDialog.active.value, false)
    assert.equal(view.commerceContent(view.dialogs[0].props.token), undefined)
    const [read, write] = view.requests
    assert.equal(view.requests.length, 2)
    assert.match(read.path, /\/online-payment\/cancellation$/)
    assert.equal(write.path.split('/').at(-1), archived ? 'deactivate-archived-invoice' : 'deactivate-unpaid')
    assert.equal(write.options.body.expected_revision, 7)
    assert.equal(write.options.retry, 0)
    assert.equal(write.settings.logoutOnUnauthorized, false)
    assert.equal(view.outcome.value, 'confirmed')
    assert.equal(view.events[0][0], 'changed')
  })
}

test('a stale order revision is refreshed without a mutation', async t => {
  const view = setup(t, { revision: 8 })
  await view.confirm()
  assert.equal(view.requests.length, 1)
  assert.equal(view.events[0][0], 'changed')
})

test('uncertain bank outcome blocks another submission from the same card', async t => {
  const view = setup(t, { reject: { code: 'invoice_removal_unconfirmed' } })
  await view.confirm()
  assert.equal(view.outcome.value, 'review')
  await view.confirm()
  assert.equal(view.requests.length, 2)
})

test('permissions and paid status suppress the action', async t => {
  for (const options of [{ permitted: false }, { orderPatch: { payment_status: 'paid_production' } }]) {
    const view = setup(t, options)
    assert.equal(view.action.value, null)
    await view.confirm()
    assert.equal(view.requests.length, 0)
  }
})

for (const archived of [false, true]) {
  test(`expired invoice confirms ${archived ? 'archive closure' : 'reserve release'}`, async t => {
    const view = setup(t, { archived, responsePatch: { invoice_status: 'expired' } })
    await view.confirm()
    assert.equal(view.outcome.value, 'confirmed')
    assert.match(view.confirmation.value, /Термін дії інвойсу Mono минув/)
    assert.match(view.confirmation.value, archived ? /резерв залишилися без змін/ : /активний резерв знято/)
    assert.deepEqual(view.events, [['changed']])
  })
}

test('unexpected invoice status, order status or order identity still requires review', async t => {
  for (const responsePatch of [{ invoice_status: 'processing' }, { invoice_status: 'expired', order_status: 'pending' }, { invoice_status: 'expired', order_id: 43 }]) {
    const view = setup(t, { responsePatch })
    await view.confirm()
    assert.equal(view.outcome.value, 'review')
    assert.equal(view.confirmation.value, '')
    assert.deepEqual(view.events, [])
  }
})
