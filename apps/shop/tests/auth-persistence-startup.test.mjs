import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import ts from 'typescript-test-api'

const require = createRequire(import.meta.url)
const pinia = await import(pathToFileURL(require.resolve('pinia')).href)
let sequence = 0
const importSource = source => import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString('base64')}#${sequence++}`)
const customer = { id: 42, phone: '+380990000001', name: 'Customer' }

const setup = async ({ api, legacySnapshot = true, existingSession = false } = {}) => {
  const instance = pinia.createPinia()
  pinia.setActivePinia(instance)
  const calls = []
  const storage = new Map()
  const nuxtApp = {}
  if (legacySnapshot) storage.set('shop-customer-auth', JSON.stringify({ accessToken: 'legacy-secret', tokenType: 'Bearer', customer }))

  const cart = {
    $state: { items: [], ownerScope: 'guest' }, items: [],
    $patch(snapshot) { Object.assign(this, snapshot); Object.assign(this.$state, snapshot) },
    $subscribe() {}, prepareSession() {}, syncFromServer: async () => {}, mergeAnonymousIntoServer: async () => {},
  }
  const favorites = {
    $state: { items: [], products: [], ownerScope: 'guest' }, items: [], products: [],
    $patch(snapshot) { Object.assign(this, snapshot); Object.assign(this.$state, snapshot) },
    $subscribe() {}, prepareSession() {}, syncFromServer: async () => {}, mergeAnonymousIntoServer: async () => {},
  }
  let ready
  Object.defineProperty(globalThis, 'navigator', {
    value: { locks: { request: async (_name, _options, callback) => callback() } },
    configurable: true,
  })
  Object.assign(globalThis, {
    reportCommerceError: () => {},
    broadcastCustomerSessionChange: () => {},
    clearCustomerSessionAccessLease: () => {},
    clearPendingCustomerRefreshId: () => {},
    setCustomerSessionAccessLease: () => {},
    useState: (_key, init) => ({ value: init() }),
    defineStore: pinia.defineStore,
    defineNuxtPlugin: plugin => plugin,
    useNuxtApp: () => nuxtApp,
    useCartStore: () => cart,
    useFavoritesStore: () => favorites,
    useApi: () => async path => {
      calls.push(path)
      if (api) return api(path)
      return customer
    },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    },
  })

  Object.assign(globalThis, await importSource(await readFile(new URL('../../../packages/shared-utils/src/sessionTransitionGate.ts', import.meta.url), 'utf8')))
  const authSource = (await readFile(new URL('../stores/customerAuth.ts', import.meta.url), 'utf8'))
    .replace(/^import .*commerceTelemetry.*\n/m, '')
    .replace(/^import .*customerSessionSync.*\n/m, '')
    .replace(/^import .*sessionRefreshState.*\n/m, '')
    .replace(/^import .*shared-utils.*\n/m, '')
  const { useCustomerAuthStore } = await importSource(authSource)
  const auth = useCustomerAuthStore(instance)
  if (existingSession) auth.setSession({ customer, is_new_customer: false, attempts_left_today: 4 })
  Object.assign(globalThis, { useCustomerAuthStore: () => auth })
  const pluginSource = (await readFile(new URL('../plugins/persist.client.ts', import.meta.url), 'utf8')).replace(/^import .*\n/gm, '')
  const plugin = await importSource(pluginSource)
  plugin.default({ hook: (name, callback) => { assert.equal(name, 'app:mounted'); ready = callback } })

  return {
    auth, calls, storage, ready,
    async start() {
      ready()
      await new Promise(resolve => setImmediate(resolve))
    },
    dispose() {
      pinia.disposePinia(instance)
    },
  }
}

test('startup deletes the legacy JWT snapshot and restores identity from cookie /me', async () => {
  const state = await setup()
  await state.start()
  assert.deepEqual(state.calls, ['/public/customers/me'])
  assert.equal(state.auth.customer.id, customer.id)
  assert.equal(state.auth.isAuthenticated, true)
  assert.equal('accessToken' in state.auth, false)
  assert.equal('tokenType' in state.auth, false)
  assert.equal(state.storage.has('shop-customer-auth'), false)
  state.dispose()
})

test('401 from /me is logged out, not restored from the legacy browser snapshot', async () => {
  const state = await setup({ api: async () => { throw { statusCode: 401 } } })
  await state.start()
  assert.equal(state.auth.customer, null)
  assert.equal(state.auth.sessionStatus, 'anonymous')
  assert.equal(state.storage.has('shop-customer-auth'), false)
  state.dispose()
})

test('an offline /me check keeps a current-tab identity without persisting the customer', async () => {
  const state = await setup({ api: async () => { throw new Error('offline') }, legacySnapshot: false, existingSession: true })
  await state.start()
  assert.equal(state.auth.customer.id, customer.id)
  assert.equal(state.auth.sessionStatus, 'offline')
  assert.equal(state.storage.has('shop-customer-auth'), false)
  state.dispose()
})

test('a session established before deferred persistence stays current when /me completes', async () => {
  const nextCustomer = { ...customer, id: 43 }
  const state = await setup({ api: async () => nextCustomer, legacySnapshot: false, existingSession: true })
  state.auth.setSession({ customer: nextCustomer, is_new_customer: true, attempts_left_today: 3 })
  const beforeRevision = state.auth.sessionRevision
  await state.start()
  assert.equal(state.auth.sessionRevision, beforeRevision)
  assert.equal(state.auth.customer.id, nextCustomer.id)
  assert.equal(state.auth.sessionStatus, 'authenticated')
  assert.equal(state.storage.has('shop-customer-auth'), false)
  state.dispose()
})
