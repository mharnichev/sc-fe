import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import test from 'node:test'
import ts from 'typescript-test-api'

const source = readFileSync(new URL('../composables/useApi.ts', import.meta.url), 'utf8')
  .replace(/^import .*\n/gm, '')
  .replaceAll('import.meta.client', 'true')
  .replaceAll('import.meta.server', 'false')
const compile = code => ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.None } }).outputText
const inputSafety = {}
const inputSafetySource = readFileSync(new URL('../utils/inputSafety.ts', import.meta.url), 'utf8')
vm.runInNewContext(compile(inputSafetySource), { exports: inputSafety })

const makeApi = (auth = { customer: null, sessionStatus: 'anonymous', fetchMe: async () => {}, handlePrincipalContextChanged: async () => {} }, dispatch = async () => ({})) => {
  const states = new Map()
  const pendingIds = new Map()
  const leases = []
  const globalThisMock = { crypto: { randomUUID: () => 'visitor-test' } }
  const refreshId = '00000000-0000-4000-8000-000000000001'
  let dispatches = 0
  const context = vm.createContext({
    ...inputSafety,
    Headers,
    SessionPrincipalContextChangedError: class SessionPrincipalContextChangedError extends Error { constructor() { super(); this.name = 'SessionPrincipalContextChangedError' } },
    exports: {},
    Date,
    Math,
    globalThis: globalThisMock,
    useRuntimeConfig: () => ({ public: { apiBase: '/api/v1' } }),
    useState: (key, init) => { if (!states.has(key)) states.set(key, { value: init() }); return states.get(key) },
    localStorage: { getItem: () => null, setItem() {} },
    window: { localStorage: { getItem: key => pendingIds.get(key) ?? null, setItem: (key, value) => pendingIds.set(key, value), removeItem: key => pendingIds.delete(key) }, crypto: { randomUUID: () => refreshId } },
    document: { visibilityState: 'visible', hasFocus: () => true },
    useNuxtApp: () => ({}),
    runSessionTransition: async (_owner, operation) => operation(),
    clearPendingCustomerRefreshId: id => { if (!id || pendingIds.get('soulcuts:shop:pending-refresh-id') === id) pendingIds.delete('soulcuts:shop:pending-refresh-id') },
    getCustomerSessionAccessLease: () => null,
    getCustomerSessionClockNow: () => Date.now(),
    getPendingCustomerRefreshId: () => refreshId,
    getSharedCustomerSessionRenewalMetadata: () => null,
    hasRecentTrustedSessionActivity: () => false,
    setCustomerSessionAccessLease: (principalId, response, publish) => leases.push({ principalId, response, publish }),
    updateCustomerSessionServerTime: () => {},
    useCustomerAuthStore: () => auth,
    $fetch: { create: config => {
      const fetch = async (request, options = {}) => {
        await config.onRequest({ request, options })
        dispatches++
        const response = await dispatch(request, options)
        await config.onResponse?.({ options, response })
        return response
      }
      Object.assign(fetch, config)
      return fetch
    } },
  })
  vm.runInContext(compile(source) + '\nglobalThis.api = useApi()', context)
  return Object.assign(globalThisMock.api, { getDispatchCount: () => dispatches, leases })
}

test('customer session creation uses same-origin cookies without an expected principal', async () => {
  const api = makeApi()
  const options = { method: 'POST', body: { phone: '+380991234567', otp_code: '123456' }, headers: { 'X-Request-ID': 'test' } }
  await api.onRequest({ request: '/public/customers/auth/verify-session', options })
  assert.equal(options.credentials, 'same-origin')
  assert.equal(options.cache, 'no-store')
  assert.equal(new Headers(options.headers).has('Authorization'), false)
  assert.equal(new Headers(options.headers).has('X-Expected-Principal'), false)
  assert.equal(options.retry, 0)
})

test('guest payment tokens omit customer cookies and principal binding', async () => {
  const api = makeApi()
  const options = { method: 'POST', headers: { 'X-Order-Payment-Token': 'guest-payment-only' } }
  await api.onRequest({ request: '/public/orders/42/online-payment', options })
  assert.equal(options.credentials, 'omit')
  assert.equal(new Headers(options.headers).has('Authorization'), false)
  assert.equal(new Headers(options.headers).has('X-Expected-Principal'), false)
})

test('authenticated customer requests snapshot the bound principal', async () => {
  const api = makeApi({ customer: { id: 42 }, sessionStatus: 'authenticated' })
  const options = { method: 'POST', headers: { 'X-Expected-Principal': 'customer:999' } }
  await api.onRequest({ request: '/public/checkout-reminders/checkpoint', options })
  assert.equal(new Headers(options.headers).get('X-Expected-Principal'), 'customer:42')
  assert.equal(options.retry, 0)
})

test('a known customer remains bound when a later session check is offline', async () => {
  const api = makeApi({ customer: { id: 42 }, sessionStatus: 'offline' })
  const options = { method: 'POST' }
  await api.onRequest({ request: '/public/customers/me/phone-change/request-otp', options })
  assert.equal(new Headers(options.headers).get('X-Expected-Principal'), 'customer:42')
  assert.equal(options.retry, 0)
})

test('cold-start optional requests wait for /me and guest requests remain unbound', async () => {
  const calls = []
  const auth = {
    customer: null,
    sessionStatus: 'checking',
    initialSessionBootstrap: true,
    async fetchMe() { calls.push('/public/customers/me'); this.sessionStatus = 'anonymous' },
    handlePrincipalContextChanged: async () => {},
  }
  const api = makeApi(auth)
  const options = { method: 'POST', headers: {} }
  await api.onRequest({ request: '/public/orders', options })
  assert.deepEqual(calls, ['/public/customers/me'])
  assert.equal(auth.sessionStatus, 'anonymous')
  assert.equal(new Headers(options.headers).has('X-Expected-Principal'), false)
  assert.equal(options.credentials, 'same-origin')
  assert.equal(options.retry, undefined)
})

test('authenticated cold-start permits only the explicitly completed principal snapshot', async () => {
  const auth = {
    customer: null,
    sessionStatus: 'checking',
    initialSessionBootstrap: true,
    principalTransitionRevision: 4,
    async fetchMe() {
      this.customer = { id: 42 }
      this.sessionStatus = 'authenticated'
    },
    handlePrincipalContextChanged: async () => {},
  }
  const api = makeApi(auth)
  const options = { method: 'GET' }
  await api.onRequest({ request: '/public/products', options })
  assert.equal(new Headers(options.headers).get('X-Expected-Principal'), 'customer:42')
  assert.equal(options.retry, 0)
})

test('an A action is rejected if the awaited bootstrap changes state to B', async () => {
  let resolveCheck
  let checkStarted
  const started = new Promise(resolve => { checkStarted = resolve })
  const check = new Promise(resolve => { resolveCheck = resolve })
  const auth = {
    customer: { id: 1 },
    sessionStatus: 'checking',
    initialSessionBootstrap: true,
    principalTransitionRevision: 7,
    async fetchMe() { checkStarted(); return check },
    handlePrincipalContextChanged: async () => {},
  }
  const api = makeApi(auth)
  const action = api('/public/orders', { method: 'POST', body: { total: 1 } })
  await started
  auth.customer = { id: 2 }
  auth.principalTransitionRevision++
  auth.sessionStatus = 'authenticated'
  resolveCheck(auth.customer)

  await assert.rejects(action, error => error.name === 'SessionPrincipalContextChangedError')
  assert.equal(api.getDispatchCount(), 0)
})

test('cold-start optional requests fail closed offline before transport', async () => {
  const auth = {
    customer: null,
    sessionStatus: 'checking',
    initialSessionBootstrap: true,
    async fetchMe() { this.sessionStatus = 'offline'; throw new Error('offline') },
    handlePrincipalContextChanged: async () => {},
  }
  const api = makeApi(auth)
  await assert.rejects(api.onRequest({ request: '/public/orders', options: { method: 'POST' } }), /offline/)
  assert.equal(auth.sessionStatus, 'offline')
})

test('a stale customer action during post-mismatch revalidation is rejected before bootstrap', async () => {
  let revalidations = 0
  const auth = {
    customer: null,
    sessionStatus: 'checking',
    initialSessionBootstrap: false,
    principalTransitionRevision: 8,
    async fetchMe() { revalidations++; this.customer = { id: 42 }; this.sessionStatus = 'authenticated' },
    handlePrincipalContextChanged: async () => {},
  }
  const api = makeApi(auth)

  await assert.rejects(api('/public/orders', { method: 'POST', body: { total: 1 } }), error => error.name === 'SessionPrincipalContextChangedError')
  assert.equal(revalidations, 0)
  assert.equal(api.getDispatchCount(), 0)
})

test('principal mismatch triggers local revalidation without retrying the request', async () => {
  let revalidations = 0
  const api = makeApi({ customer: { id: 42 }, sessionStatus: 'authenticated', handlePrincipalContextChanged: async () => { revalidations++ } })
  api.onResponseError({ options: {}, response: { status: 409, _data: { detail: 'principal_context_changed' } } })
  api.onResponseError({ options: {}, response: { status: 409, _data: { detail: 'cart_conflict' } } })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(revalidations, 1)
})

test('a late successful A response is discarded and the request is not replayed after a switch begins', async () => {
  let resolveResponse, requests = 0
  const response = new Promise(resolve => { resolveResponse = resolve })
  const auth = {
    customer: { id: 1 }, sessionStatus: 'authenticated', sessionRevision: 4, principalTransitionRevision: 8,
    pendingPrincipalChange: null, principalCheckInProgress: false,
    handlePrincipalContextChanged: async () => {},
  }
  const api = makeApi(auth, async () => { requests++; return response })
  const operation = api('/public/customers/me/orders', { method: 'GET' })
  await new Promise(resolve => setImmediate(resolve))
  auth.principalTransitionRevision++
  auth.pendingPrincipalChange = { status: 'changed', principalId: 2, error: '' }
  resolveResponse({ items: [{ id: 12, note: 'A-only' }] })
  await assert.rejects(operation, error => error.name === 'SessionPrincipalContextChangedError')
  assert.equal(requests, 1)
})

test('silent same-principal renewal leaves an in-flight customer response valid', async () => {
  let releaseBusiness, markBusinessStarted
  const businessStarted = new Promise(resolve => { markBusinessStarted = resolve })
  const businessResponse = new Promise(resolve => { releaseBusiness = resolve })
  const auth = {
    customer: { id: 42 }, sessionStatus: 'authenticated', sessionRevision: 6, principalTransitionRevision: 11,
    pendingPrincipalChange: null, principalCheckInProgress: false,
    handlePrincipalContextChanged: async () => {},
  }
  const api = makeApi(auth, async (request, options) => {
    if (String(request).includes('/session/renew')) {
      assert.equal(options.body.recent_user_activity, true)
      return {
        session_generation: 'd'.repeat(32),
        server_time: '2026-12-08T00:00:00Z',
        access_expires_at: '2026-12-08T00:15:00Z',
        idle_expires_at: '2027-01-01T00:00:00Z',
        absolute_expires_at: '2027-12-01T00:00:00Z',
      }
    }
    markBusinessStarted()
    return businessResponse
  })
  const business = api('/public/customers/me/orders', { method: 'GET' })
  await businessStarted
  const renewal = await api('/public/customers/auth/session/renew', {
    method: 'POST',
    body: { recent_user_activity: true },
    retry: 0,
  })
  assert.equal(renewal.absolute_expires_at, '2027-12-01T00:00:00Z')
  releaseBusiness({ items: [{ id: 17 }] })
  assert.deepEqual(await business, { items: [{ id: 17 }] })
  assert.equal(auth.sessionRevision, 6)
  assert.equal(auth.principalTransitionRevision, 11)
  assert.equal(api.getDispatchCount(), 2)
})

test('pending principal change blocks commerce requests and permits only an unbound /me check', async () => {
  const auth = {
    customer: { id: 1 }, sessionStatus: 'authenticated', sessionRevision: 4, principalTransitionRevision: 8,
    pendingPrincipalChange: { status: 'changed', principalId: 2, error: '' }, principalCheckInProgress: true,
    handlePrincipalContextChanged: async () => {},
  }
  const api = makeApi(auth)
  await assert.rejects(api('/public/orders', { method: 'POST' }), error => error.name === 'SessionPrincipalContextChangedError')
  assert.equal(api.getDispatchCount(), 0)
  const options = { method: 'GET' }
  await api.onRequest({ request: '/public/customers/me', options })
  assert.equal(api.getDispatchCount(), 0)
  assert.equal(new Headers(options.headers).has('X-Expected-Principal'), false)
})
