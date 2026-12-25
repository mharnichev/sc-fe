import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript-test-api'

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')
const compile = source => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const utils = await import(`data:text/javascript;base64,${Buffer.from(compile(await read('utils/inventory.ts'))).toString('base64')}`)
const page = await read('pages/inventory/receiving.vue')
const script = compile(page.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1].replace(/^import .*\n/gm, ''))
const apiSource = await read('composables/useBackofficeApi.ts')
const draft = { id: 12, status: 'draft', reason: 'test', items: [] }
const product = { id: 7, name: 'Test', barcode: 'ABC', on_hand: 0 }

function memoryStorage() {
  const data = new Map()
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) }
}

function harness(add, storage = memoryStorage(), getReceipt = async () => draft, overrides = {}) {
  const ref = value => ({ value })
  const computed = getter => ({ get value() { return getter() } })
  const noop = () => {}
  const guards = []
  const watchers = []
  const dialogs = []
  const modal = {
    open(key, props, options) {
      return new Promise(resolve => {
        dialogs.push({ key, props, ...options, close: resolve })
        options.signal.addEventListener('abort', () => resolve(), { once: true })
      })
    },
  }
  const globals = { nextTick: noop, useBookingFormatting: () => ({ todayInput: () => '2026-12-23', formatMoney: String }), useConfirm: () => ({ cancel() {} }), useModalStore: () => modal,
    provide: () => {},
    ...utils, ref, shallowRef: ref, computed, watch: (target, callback) => { if (!Array.isArray(target)) watchers.push(callback) }, onMounted: noop, onBeforeUnmount: noop,
    sessionStorage: storage, window: {},
    onBeforeRouteLeave: guard => guards.push(guard), onBeforeRouteUpdate: guard => guards.push(guard),
    definePageMeta: noop, useAuthStore: () => ({ user: { role: 'barber', can_post_inventory: false, ...overrides.user } }), navigateTo: noop,
    useRoute: () => ({ query: { id: '12' } }), useRouter: () => ({ replace: noop }),
    useBaseToastNotification: () => ({ success: noop }),
    useBackofficeApi: () => ({ addInventoryReceiptItem: add, lookupInventoryProductByBarcode: async () => product, getInventoryReceipt: getReceipt, ...overrides.api }),
  }
  const state = new Function(...Object.keys(globals), `${script}\nreturn { receipt, clearSelectedProduct, expirationDate, selectedProduct, quantity, unitCost, batchNumber, allocationQuantities, pendingAdd, adding, addLocked, errorMessage, addItem, loadReceipt, selectProduct, postReceipt, posting, confirmPosting, postedBalances, guards: null };`)(...Object.values(globals))
  state.receipt.value = structuredClone(draft)
  state.selectedProduct.value = product
  state.unitCost.value = 5
  state.quantity.value = 3
  state.dialogs = dialogs
  state.guards = guards
  state.restore = async () => { state.receipt.value = null; await watchers[0](12) }
  state.storage = storage
  return state
}

test('add-row API never sends a keyless request and preserves explicit retry keys', async () => {
  const start = apiSource.indexOf('  const addInventoryReceiptItem =')
  const source = compile(apiSource.slice(start, apiSource.indexOf('  const postInventoryReceipt', start)))
  const calls = []
  const add = new Function('api', 'idempotencyHeaders', `${source}; return addInventoryReceiptItem`)(
    (...args) => { calls.push(args); return draft }, key => ({ 'Idempotency-Key': key }),
  )
  for (const key of [undefined, '', '  ', 'x'.repeat(129)]) assert.throws(() => add(12, {}, key))
  assert.equal(calls.length, 0)
  await add(12, { quantity: 3 }, 'intent-1')
  assert.equal(calls[0][1].headers['Idempotency-Key'], 'intent-1')
})

test('ambiguous committed response retries the SAME immutable payload and key; receipt is authoritative', async () => {
  const calls = []
  const serverReceipt = { ...draft, items: [{ id: 1, product_id: 7, quantity: 9, allocations: [] }] }
  const state = harness(async (id, payload, key) => {
    calls.push({ id, payload, key })
    if (calls.length === 1) throw new TypeError('Network response lost after commit')
    return serverReceipt
  })
  await state.addItem()
  const pending = state.pendingAdd.value
  assert.equal(state.quantity.value, 3)
  assert.equal(state.addLocked.value, true)
  assert.ok(state.guards.every(guard => guard() === true), 'navigation is safe once the tuple is durable')
  assert.throws(() => { pending.payload.quantity = 99 }, TypeError)
  assert.throws(() => { pending.payload.allocations.push({ order_item_id: 2, quantity: 1 }) }, TypeError)
  await state.selectProduct(product)
  assert.equal(state.quantity.value, 3, 'scan cannot change an unresolved intent')
  // Even programmatic form changes must not alter a retry.
  state.quantity.value = 99
  state.batchNumber.value = 'changed'
  await state.addItem()
  assert.deepEqual(calls[1], calls[0])
  assert.equal(calls[1].payload.quantity, 3)
  assert.equal(state.receipt.value, serverReceipt)
  assert.equal(state.receipt.value.items[0].quantity, 9, 'do not locally add the replay quantity')
  assert.equal(state.pendingAdd.value, null)
  assert.equal(state.quantity.value, 1)
  assert.ok(state.guards.every(guard => guard() === true))
  assert.equal(state.selectedProduct.value, null)
  await state.selectProduct({ ...product, purchase_unit_cost: 5 })
  await state.addItem()
  assert.notEqual(calls[2].key, calls[1].key, 'a new intentional scan/add gets a fresh key')
  assert.equal(calls[2].payload.quantity, 1)
})

test('manual reselection preserves quantity while an explicit repeat scan adds one', () => {
  const state = harness(async () => draft)
  state.quantity.value = 10
  state.selectProduct(product)
  assert.equal(state.quantity.value, 10)
  state.selectProduct(product, true)
  assert.equal(state.quantity.value, 11)
  state.selectProduct({ ...product, id: 9 })
  assert.equal(state.quantity.value, 1)
})

test('late draft balances cannot overwrite confirmed posted balances for the same receipt', async () => {
  const populatedDraft = { ...draft, items: [{ id: 1, product_id: product.id, quantity: 3, allocations: [] }] }
  const balanceResponses = []
  const state = harness(async () => populatedDraft, memoryStorage(), async () => populatedDraft, {
    user: { can_post_inventory: true },
    api: {
      getInventoryProduct: () => new Promise(resolve => balanceResponses.push(resolve)),
      postInventoryReceipt: async () => ({ ...populatedDraft, status: 'posted' }),
    },
  })
  await state.loadReceipt()
  state.clearSelectedProduct()
  await state.postReceipt(state.receipt.value, false)
  assert.equal(balanceResponses.length, 2)
  balanceResponses[1]({ ...product, on_hand: 3 })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(state.postedBalances.value[product.id].on_hand, 3)
  balanceResponses[0]({ ...product, on_hand: 0 })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(state.receipt.value.status, 'posted')
  assert.equal(state.postedBalances.value[product.id].on_hand, 3)
})

test('double submit is suppressed and form stays locked while add is in flight', async () => {
  let resolve
  let calls = 0
  const state = harness(() => { calls++; return new Promise(done => { resolve = done }) })
  const first = state.addItem()
  await state.addItem()
  assert.equal(calls, 1)
  assert.equal(state.addLocked.value, true)
  assert.ok(state.guards.every(guard => guard() === false))
  resolve(draft)
  await first
  assert.equal(state.addLocked.value, false)
})

test('lost response plus reload restores the receipt-scoped tuple before retry', async () => {
  const storage = memoryStorage()
  const calls = []
  const initial = harness(async (id, payload, key) => {
    calls.push({ id, payload, key })
    assert.ok(storage.getItem(utils.receiptItemStorageKey(id)), 'persisted before the API call')
    throw new Error('lost response after commit')
  }, storage)
  await initial.addItem()
  assert.equal(utils.restoreReceiptItemRequest(storage, 99), null, 'another receipt must not inherit this request')
  const reloaded = harness(async (id, payload, key) => { calls.push({ id, payload, key }); return draft }, storage)
  await reloaded.restore()
  reloaded.selectedProduct.value = null
  await reloaded.addItem()
  assert.deepEqual(calls[1], calls[0])
  assert.equal(storage.getItem(utils.receiptItemStorageKey(12)), null)
})

test('storage failures never send a non-durable intent; corrupt recovery fails closed', async () => {
  let calls = 0
  const unavailable = { ...memoryStorage(), setItem: () => { throw new Error('storage blocked') } }
  const state = harness(async () => { calls++; return draft }, unavailable)
  await state.addItem()
  assert.equal(calls, 0)
  const storage = memoryStorage()
  storage.setItem(utils.receiptItemStorageKey(12), '{corrupt')
  const restored = harness(async () => { calls++; return draft }, storage)
  await restored.restore()
  await restored.addItem()
  assert.equal(calls, 0)
  assert.equal(restored.addLocked.value, true)
})

test('failed GET after reload permits safe recovery without dropping the pending add tuple or editing lock', async () => {
  const storage = memoryStorage()
  const calls = []
  const original = harness(async (id, payload, key) => {
    calls.push({ id, payload, key })
    throw new Error('response lost after commit')
  }, storage)
  await original.addItem()
  const rawTuple = storage.getItem(utils.receiptItemStorageKey(12))
  let gets = 0
  const reloaded = harness(async (id, payload, key) => { calls.push({ id, payload, key }); return draft }, storage, async () => {
    if (++gets === 1) throw { response: { status: 503 }, data: { detail: 'Reload unavailable' } }
    return draft
  })
  await reloaded.restore()
  const pending = reloaded.pendingAdd.value
  assert.equal(reloaded.receipt.value, null)
  assert.match(reloaded.errorMessage.value, /Reload unavailable/)
  assert.equal(reloaded.addLocked.value, true)
  await reloaded.addItem()
  assert.equal(calls.length, 1, 'add retry waits for receipt recovery')
  await reloaded.loadReceipt()
  assert.equal(gets, 2)
  assert.equal(reloaded.pendingAdd.value, pending)
  assert.equal(storage.getItem(utils.receiptItemStorageKey(12)), rawTuple)
  assert.equal(reloaded.addLocked.value, true)
  await reloaded.selectProduct(product)
  assert.equal(reloaded.quantity.value, 3)
  await reloaded.addItem()
  assert.deepEqual(calls[1], calls[0])
  assert.equal(calls.length, 2)
  assert.equal(storage.getItem(utils.receiptItemStorageKey(12)), null)
  assert.match(page, /v-if="receiptIdFromRoute && !adding"[^>]*@click="loadReceipt\(\)"/)
})

test('a rejected retry must not discard an earlier uncertain committed request', async () => {
  const calls = []
  const state = harness(async (id, payload, key) => {
    calls.push({ id, payload, key })
    if (calls.length === 1) throw new Error('response lost')
    if (calls.length === 2) throw { response: { status: 401 } }
    return draft
  })
  await state.addItem()
  await state.addItem()
  assert.equal(state.addLocked.value, true)
  await state.addItem()
  assert.deepEqual(calls[2], calls[0])
})

test('definite validation rejection permits an edited payload only with a NEW key', async () => {
  for (const status of [400, 422]) {
    const calls = []
    const state = harness(async (id, payload, key) => {
      calls.push({ payload, key })
      if (calls.length === 1) throw { response: { status } }
      return draft
    })
    await state.addItem()
    assert.equal(state.pendingAdd.value, null)
    state.quantity.value = 4
    await state.addItem()
    assert.notEqual(calls[0].key, calls[1].key)
    assert.equal(calls[1].payload.quantity, 4)
  }
})

test('409 keeps the tuple and surfaces conflict instead of silently creating a new request', async () => {
  const calls = []
  const state = harness(async (id, payload, key) => {
    calls.push({ id, payload, key })
    throw { response: { status: 409, _data: { detail: 'Idempotency key is already in use for a different receipt item request' } } }
  })
  await state.addItem()
  assert.equal(state.addLocked.value, true)
  assert.match(state.errorMessage.value, /different receipt item request/)
  state.quantity.value = 4
  await state.addItem()
  assert.deepEqual(calls[1], calls[0])
})

test('timeout and server errors remain uncertain; allocations are deeply snapshotted', () => {
  for (const cause of [new Error('timeout'), { statusCode: 408 }, { response: { status: 500 } }]) {
    assert.equal(utils.isDefiniteInventoryRejection(cause), false)
  }
  const payload = { product_id: 7, quantity: 3, purchase_unit_cost: 5, allocations: [{ order_item_id: 2, quantity: 1 }] }
  const request = utils.createReceiptItemRequest(12, payload)
  payload.allocations[0].quantity = 3
  assert.equal(request.payload.allocations[0].quantity, 1)
  assert.throws(() => { request.payload.allocations[0].quantity = 3 }, TypeError)
  assert.match(page, /<fieldset :disabled="addLocked \|\| posting \|\| pickerBusy"/)
  assert.match(page, /beforeunload/)
})


test('master without effective posting permission never calls post API', async () => {
  let calls = 0
  const state = harness(async () => draft, memoryStorage(), async () => draft, { api: { postInventoryReceipt: async () => { calls++; return { ...draft, status: 'posted' } } } })
  await state.postReceipt(state.receipt.value, false)
  assert.equal(calls, 0)
  assert.equal(state.receipt.value.status, 'draft')
})

test('posting keeps draft until confirmed and uses same durable key after network loss', async () => {
  const keys = []
  const state = harness(async () => draft, memoryStorage(), async () => draft, {
    user: { can_post_inventory: true },
    api: { postInventoryReceipt: async (id, key) => {
      keys.push(key)
      if (keys.length === 1) throw new TypeError('response lost')
      if (keys.length === 2) return draft
      return { ...draft, status: 'posted', items: [] }
    } },
  })
  state.clearSelectedProduct()
  state.receipt.value.items = [{ id: 1, product_id: 7, quantity: 3, allocations: [] }]
  await state.postReceipt(state.receipt.value, false)
  assert.equal(state.receipt.value.status, 'draft')
  await state.postReceipt(state.receipt.value, false)
  assert.equal(state.receipt.value.status, 'draft', 'draft API response must not announce posting')
  await state.postReceipt(state.receipt.value, false)
  assert.equal(state.receipt.value.status, 'posted')
  assert.equal(new Set(keys).size, 1)
})

test('new product prefills only its purchase cost and clears the previous product cost if missing', () => {
  const state = harness(async () => draft)
  for (const [index, cost, expected] of [
    [8, '12.50', 12.5], [9, 0, 0], [10, undefined, null],
    [11, null, null], [12, '', null], [13, 'bad', null], [14, -1, null],
  ]) {
    state.unitCost.value = 99
    state.selectProduct({ ...product, id: index, purchase_unit_cost: cost, price: '500', shop_price: '600' })
    assert.equal(state.unitCost.value, expected)
    assert.equal(state.quantity.value, 1)
  }
})

test('reselecting or rescanning the same product preserves the edited purchase cost', () => {
  const state = harness(async () => draft)
  state.selectProduct({ ...product, id: 8, purchase_unit_cost: '12.50' })
  state.unitCost.value = 17
  state.selectProduct({ ...product, id: 8, purchase_unit_cost: '12.50' })
  assert.equal(state.unitCost.value, 17)
  state.selectProduct({ ...product, id: 8, purchase_unit_cost: '12.50' }, true)
  assert.equal(state.unitCost.value, 17)
  assert.equal(state.quantity.value, 2)
})

test('a different product clears batch, dates and order allocations while a repeat keeps them', () => {
  const state = harness(async () => draft)
  state.batchNumber.value = 'LOT'
  state.expirationDate.value = '2028-01-01'
  state.allocationQuantities.value = { 11: 1 }
  state.selectProduct(product, true)
  assert.equal(state.batchNumber.value, 'LOT')
  assert.equal(state.quantity.value, 4)
  state.selectProduct({ ...product, id: 10 })
  assert.equal(state.batchNumber.value, '')
  assert.equal(state.expirationDate.value, '')
  assert.deepEqual(state.allocationQuantities.value, {})
  assert.equal(state.quantity.value, 1)
})

test('unfinished line blocks review and posting even when a draft already has items', async () => {
  const calls = []
  const state = harness(async () => draft, memoryStorage(), async () => draft, {
    user: { can_post_inventory: true }, api: { postInventoryReceipt: async () => calls.push(true) },
  })
  state.receipt.value.items = [{ id: 1, product_id: 7, quantity: 3, purchase_unit_cost: '5', allocations: [] }]
  state.confirmPosting()
  assert.equal(state.dialogs.length, 0)
  await state.postReceipt(state.receipt.value, false)
  assert.equal(calls.length, 0)
  state.clearSelectedProduct()
  state.confirmPosting()
  assert.equal(state.dialogs[0].key, 'inventory.receiptReview')
  assert.equal(state.dialogs[0].props.total, '15.00')
  state.selectProduct(product)
  await state.dialogs[0].beforeResolve()
  assert.equal(calls.length, 0)
})
