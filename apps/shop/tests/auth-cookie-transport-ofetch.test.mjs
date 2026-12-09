import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import test from 'node:test'
import ts from 'typescript-test-api'

const require = createRequire(import.meta.url)
const ofetchDirectory = fileURLToPath(new URL('../../../node_modules/.pnpm/node_modules', import.meta.url))
const { createFetch } = require(require.resolve('ofetch', { paths: [ofetchDirectory] }))
const source = readFileSync(new URL('../composables/useApi.ts', import.meta.url), 'utf8')
  .replace(/^import .*\n/gm, '')
  .replaceAll('import.meta.client', 'true')
  .replaceAll('import.meta.server', 'false')
const compile = code => ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.None } }).outputText
const inputSafety = {}
const inputSafetySource = readFileSync(new URL('../utils/inputSafety.ts', import.meta.url), 'utf8')
vm.runInNewContext(compile(inputSafetySource), { exports: inputSafety })

const renewalMetadata = () => ({
  session_generation: 'e'.repeat(32),
  server_time: new Date().toISOString(),
  access_expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
  idle_expires_at: new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
  absolute_expires_at: new Date(Date.now() + 365 * 86400 * 1000).toISOString(),
})

const makeApi = (dispatch, authOverrides = {}, runtime = {}) => {
  const calls = []
  const leases = []
  const binds = []
  const clears = []
  const stateValues = new Map()
  const localValues = new Map()
  const refreshIds = []
  const globalThisMock = { crypto: { randomUUID: () => 'visitor-test' } }
  const owner = {}
  const auth = {
    customer: { id: 42 },
    sessionStatus: 'authenticated',
    initialSessionBootstrap: false,
    sessionRevision: 3,
    principalTransitionRevision: 5,
    principalCheckInProgress: false,
    pendingPrincipalChange: null,
    fetchMe: async () => {},
    handlePrincipalContextChanged: async () => { authOverrides.revalidations?.push(true) },
    ...authOverrides,
  }
  const fetch = createFetch({
    Headers,
    AbortController,
    fetch: async (request, options) => {
      const requestHeaders = new Headers(options.headers)
      const parsedBody = typeof options.body === 'string' ? JSON.parse(options.body) : options.body
      const call = {
        request: String(request),
        method: String(options.method || 'GET').toUpperCase(),
        body: parsedBody,
        headers: requestHeaders,
      }
      calls.push(call)
      const result = await dispatch(call)
      if (result instanceof Response) return result
      return new Response(JSON.stringify(result.body), {
        status: result.status ?? 200,
        headers: { 'content-type': 'application/json', ...result.headers },
      })
    },
  })
  const context = vm.createContext({
    ...inputSafety,
    Headers,
    exports: {},
    Date,
    Math,
    globalThis: globalThisMock,
    SessionPrincipalContextChangedError: class SessionPrincipalContextChangedError extends Error { constructor() { super(); this.name = 'SessionPrincipalContextChangedError' } },
    runSessionTransition: runtime.runSessionTransition ?? (async (_owner, operation) => operation()),
    getSessionRevalidationTransition: () => null,
    navigator: { locks: { request: async (_name, _options, operation) => operation() } },
    AbortController,
    setTimeout,
    clearTimeout,
    useNuxtApp: () => owner,
    useRuntimeConfig: () => ({ apiBase: 'https://api.test/api/v1', public: { apiBase: 'https://api.test/api/v1' } }),
    useState: (key, init) => { if (!stateValues.has(key)) stateValues.set(key, { value: init() }); return stateValues.get(key) },
    localStorage: {
      getItem: key => localValues.get(key) ?? null,
      setItem: (key, value) => localValues.set(key, value),
    },
    document: { visibilityState: 'visible', hasFocus: () => true },
    window: { localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, crypto: { randomUUID: () => 'refresh-test' } },
    useCustomerAuthStore: () => auth,
    clearPendingCustomerRefreshId: id => refreshIds.push(['clear', id]),
    clearCustomerSessionAccessLease: clearShared => clears.push(clearShared),
    getCustomerSessionAccessLease: principalId => runtime.accessLease?.principalId === principalId ? runtime.accessLease : null,
    getCustomerSessionClockNow: () => Date.now(),
    getPendingCustomerRefreshId: () => '00000000-0000-4000-8000-000000000001',
    getSharedCustomerSessionRenewalMetadata: generation => runtime.sharedMetadata?.session_generation === generation ? runtime.sharedMetadata : null,
    hasRecentTrustedSessionActivity: () => false,
    setCustomerSessionAccessLease: (principalId, response, publish) => leases.push({ principalId, response, publish }),
    bindCustomerSessionAccessLease: (principalId, sessionGeneration) => binds.push({ principalId, sessionGeneration }),
    updateCustomerSessionServerTime: () => {},
    $fetch: fetch,
  })
  vm.runInContext(compile(source) + '\nglobalThis.api = useApi()', context)
  return { api: globalThisMock.api, calls, auth, leases, binds, clears, refreshIds, context, owner }
}

const installSessionGate = harness => {
  const source = readFileSync(new URL('../../../packages/shared-utils/src/sessionTransitionGate.ts', import.meta.url), 'utf8')
  vm.runInContext(compile(source), harness.context)
  harness.context.getSessionRevalidationTransition = harness.context.exports.getSessionRevalidationTransition
  return harness.context.exports
}

test('real ofetch options cloning preserves context for one expired GET retry', async () => {
  let businessCalls = 0
  const harness = makeApi(async call => {
    if (call.request.endsWith('/public/customers/auth/session/renew')) return { body: renewalMetadata() }
    businessCalls++
    if (businessCalls === 1) return { status: 401, body: { detail: { code: 'access_token_expired' } } }
    return { body: { orders: [] } }
  })

  assert.deepEqual(await harness.api('/public/customers/me/orders', { method: 'GET' }), { orders: [] })
  assert.equal(businessCalls, 2)
  assert.equal(harness.calls.length, 3)
  const renewal = harness.calls.find(call => call.request.endsWith('/public/customers/auth/session/renew'))
  assert.equal(renewal.headers.get('X-Expected-Principal'), 'customer:42')
  assert.equal(renewal.headers.get('X-Refresh-Id'), '00000000-0000-4000-8000-000000000001')
  assert.equal(harness.leases.length, 1)
  assert.equal(harness.leases[0].principalId, 42)
})

test('real ofetch refreshes but never replays an expired mutation', async () => {
  let mutationCalls = 0
  const harness = makeApi(async call => {
    if (call.request.endsWith('/public/customers/auth/session/renew')) return { body: renewalMetadata() }
    mutationCalls++
    return { status: 401, body: { detail: { code: 'access_token_expired' } } }
  })

  await assert.rejects(harness.api('/public/orders', { method: 'POST', body: { items: [] } }), /Сесію оновлено\. Повторіть дію\./)
  assert.equal(mutationCalls, 1)
  assert.equal(harness.calls.filter(call => call.request.endsWith('/public/customers/auth/session/renew')).length, 1)
  assert.equal(harness.auth.sessionStatus, 'authenticated')
})

test('unbound principal probe renews without binding or caching its lease to the old user', async () => {
  const harness = makeApi(async call => {
    if (call.request.endsWith('/public/customers/auth/session/renew')) return { body: renewalMetadata() }
    if (call.method === 'GET') return { status: 401, body: { detail: { code: 'access_token_expired' } } }
    return { body: {} }
  }, {
    customer: { id: 42 },
    pendingPrincipalChange: { status: 'changed', principalId: 99, error: '' },
    principalCheckInProgress: true,
  })

  await assert.rejects(harness.api('/public/customers/me', { method: 'GET' }), /Не вдалося оновити доступ/)
  const renewal = harness.calls.find(call => call.request.endsWith('/public/customers/auth/session/renew'))
  assert.equal(renewal.headers.has('X-Expected-Principal'), false)
  assert.equal(harness.leases.length, 1)
  assert.equal(harness.leases[0].principalId, null)
  assert.equal(harness.leases[0].publish, false)
})

test('cold customer bootstrap renews an expired cookie from its active session check', async () => {
  let meCalls = 0
  const harness = makeApi(async call => {
    if (call.request.endsWith('/public/customers/auth/session/renew')) return { body: renewalMetadata() }
    if (++meCalls === 1) return { status: 401, body: { detail: { code: 'access_token_expired' } } }
    return { body: { id: 42 }, headers: { 'X-Session-Generation': 'e'.repeat(32) } }
  }, { customer: null, sessionStatus: 'checking', initialSessionBootstrap: true })
  const gate = installSessionGate(harness)

  assert.deepEqual(await gate.runSessionRevalidation(harness.owner, false, () => harness.api('/public/customers/me', { method: 'GET' })), { id: 42 })
  assert.equal(meCalls, 2)
  const renewal = harness.calls.find(call => call.request.endsWith('/public/customers/auth/session/renew'))
  assert.ok(renewal)
  assert.equal(renewal.headers.has('X-Expected-Principal'), false)
  assert.equal(harness.calls.length, 3)
  assert.deepEqual(harness.binds, [{ principalId: 42, sessionGeneration: 'e'.repeat(32) }])
})

test('a fresh cookie profile response adopts matching shared renewal metadata before coordinator startup', async () => {
  const metadata = renewalMetadata()
  const harness = makeApi(async () => ({
    body: { id: 42 },
    headers: { 'X-Session-Generation': metadata.session_generation },
  }), {
    customer: null,
    sessionStatus: 'checking',
    initialSessionBootstrap: true,
  }, { sharedMetadata: metadata })

  assert.deepEqual(await harness.api('/public/customers/me', { method: 'GET' }), { id: 42 })
  assert.equal(harness.calls.length, 1)
  assert.equal(harness.calls[0].request.endsWith('/public/customers/me'), true)
  assert.deepEqual(harness.leases, [{ principalId: 42, response: metadata, publish: false }])
  assert.deepEqual(harness.binds, [])
})

test('successful customer logout clears the local access lease', async () => {
  const harness = makeApi(async () => ({ body: {} }))

  await harness.api('/public/customers/auth/logout', { method: 'POST' })
  assert.deepEqual(harness.clears, [undefined])
})

test('revalidation renewal does not wait behind a login transition waiting on that check', async () => {
  const harness = makeApi(async () => ({ body: {} }))
  const gate = installSessionGate(harness)
  const events = []
  const check = gate.runSessionRevalidation(harness.owner, false, async () => {
    const transition = gate.getSessionRevalidationTransition(harness.owner)
    assert.ok(transition)
    return transition(async () => { events.push('refresh'); return 'renewed' })
  })
  const login = gate.runSessionTransition(harness.owner, async () => { events.push('login') })

  assert.equal(await check, 'renewed')
  await login
  assert.deepEqual(events, ['refresh', 'login'])
})

test('a shop request is discarded if its principal changes while it waits for the refresh lock', async () => {
  let releaseLock
  let enteredLock
  const lockStarted = new Promise(resolve => { enteredLock = resolve })
  const lock = new Promise(resolve => { releaseLock = resolve })
  const harness = makeApi(async () => ({ body: {} }), {
    customer: { id: 42 },
    sessionStatus: 'authenticated',
    sessionRevision: 3,
    principalTransitionRevision: 5,
  }, {
    accessLease: { principalId: 42, accessExpiresAt: Date.now() + 1000, sessionGeneration: 'a'.repeat(32), observedAt: Date.now() },
    runSessionTransition: async (_owner, operation) => { enteredLock(); await lock; return operation() },
  })

  const request = harness.api('/public/customers/cart', { method: 'GET' })
  await lockStarted
  harness.auth.customer = { id: 99 }
  harness.auth.sessionRevision++
  harness.auth.principalTransitionRevision++
  releaseLock()

  await assert.rejects(request, error => error.name === 'SessionPrincipalContextChangedError')
  assert.equal(harness.calls.length, 0)
})

test('a shop 401 recovery does not renew or replay after its principal changes under the lock', async () => {
  let releaseLock
  let enteredLock
  const lockStarted = new Promise(resolve => { enteredLock = resolve })
  const lock = new Promise(resolve => { releaseLock = resolve })
  const harness = makeApi(async call => call.request.endsWith('/public/customers/auth/session/renew')
    ? { body: renewalMetadata() }
    : { status: 401, body: { detail: { code: 'access_token_expired' } } }, {
    customer: { id: 42 },
    sessionStatus: 'authenticated',
    sessionRevision: 3,
    principalTransitionRevision: 5,
  }, {
    accessLease: { principalId: 42, accessExpiresAt: Date.now() + 60000, sessionGeneration: 'a'.repeat(32), observedAt: Date.now() },
    runSessionTransition: async (_owner, operation) => { enteredLock(); await lock; return operation() },
  })

  const request = harness.api('/public/customers/cart', { method: 'GET' })
  await lockStarted
  harness.auth.customer = { id: 99 }
  harness.auth.sessionRevision++
  harness.auth.principalTransitionRevision++
  releaseLock()

  await assert.rejects(request, error => error.name === 'SessionPrincipalContextChangedError')
  assert.equal(harness.calls.length, 1)
  assert.equal(harness.calls.some(call => call.request.endsWith('/public/customers/auth/session/renew')), false)
})
