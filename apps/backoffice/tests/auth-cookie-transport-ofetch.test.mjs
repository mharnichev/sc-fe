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

const renewalMetadata = () => ({
  session_generation: 'f'.repeat(32),
  server_time: new Date().toISOString(),
  access_expires_at: new Date(Date.now() + 4 * 60 * 1000).toISOString(),
  idle_expires_at: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
  absolute_expires_at: new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
})

const makeApi = (dispatch, runtime = {}) => {
  const calls = []
  const leases = []
  const binds = []
  const clears = []
  const stateValues = new Map()
  const localValues = new Map()
  const auth = {
    user: { id: 42 },
    sessionStatus: 'authenticated',
    initialSessionBootstrap: false,
    sessionRevision: 3,
    principalTransitionRevision: 5,
    principalCheckInProgress: false,
    pendingPrincipalChange: null,
    revalidateSession: async () => {},
    handlePrincipalContextChanged: async () => {},
  }
  const owner = {}
  const fetch = createFetch({
    Headers,
    AbortController,
    fetch: async (request, options) => {
      const call = {
        request: String(request),
        method: String(options.method || 'GET').toUpperCase(),
        headers: new Headers(options.headers),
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
  const globalThisMock = { crypto: { randomUUID: () => 'admin-test' } }
  const context = vm.createContext({
    Headers,
    URL,
    exports: {},
    Date,
    Math,
    globalThis: globalThisMock,
    navigator: { onLine: true },
    document: { visibilityState: 'visible', hasFocus: () => true },
    window: { localStorage: {
      getItem: key => localValues.get(key) ?? null,
      setItem: (key, value) => localValues.set(key, value),
      removeItem: key => localValues.delete(key),
    }, crypto: { randomUUID: () => 'refresh-admin' } },
    SessionPrincipalContextChangedError: class SessionPrincipalContextChangedError extends Error { constructor() { super(); this.name = 'SessionPrincipalContextChangedError' } },
    runSessionTransition: runtime.runSessionTransition ?? (async (_owner, operation) => operation()),
    getSessionRevalidationTransition: () => null,
    navigator: { onLine: true, locks: { request: async (_name, _options, operation) => operation() } },
    AbortController,
    setTimeout,
    clearTimeout,
    useNuxtApp: () => owner,
    useRuntimeConfig: () => ({ public: { apiBase: 'https://api.test/api/v1' } }),
    useState: (key, init) => { if (!stateValues.has(key)) stateValues.set(key, { value: init() }); return stateValues.get(key) },
    useAuthStore: () => auth,
    clearPendingAdminRefreshId: id => {},
    clearAdminSessionAccessLease: clearShared => clears.push(clearShared),
    getAdminSessionAccessLease: principalId => runtime.accessLease?.principalId === principalId ? runtime.accessLease : null,
    getAdminSessionClockNow: () => Date.now(),
    getPendingAdminRefreshId: () => '00000000-0000-4000-8000-000000000002',
    getSharedAdminSessionRenewalMetadata: generation => runtime.sharedMetadata?.session_generation === generation ? runtime.sharedMetadata : null,
    hasRecentTrustedSessionActivity: () => false,
    setAdminSessionAccessLease: (principalId, response, publish) => leases.push({ principalId, response, publish }),
    bindAdminSessionAccessLease: (principalId, sessionGeneration) => binds.push({ principalId, sessionGeneration }),
    updateAdminSessionServerTime: () => {},
    $fetch: fetch,
  })
  vm.runInContext(compile(source) + '\nglobalThis.api = useApi()', context)
  return { api: globalThisMock.api, calls, auth, leases, binds, clears, context, owner }
}

const installSessionGate = harness => {
  const source = readFileSync(new URL('../../../packages/shared-utils/src/sessionTransitionGate.ts', import.meta.url), 'utf8')
  vm.runInContext(compile(source), harness.context)
  harness.context.getSessionRevalidationTransition = harness.context.exports.getSessionRevalidationTransition
  return harness.context.exports
}

test('real ofetch options cloning preserves admin context for one expired GET retry', async () => {
  let businessCalls = 0
  const harness = makeApi(async call => {
    if (call.request.endsWith('/backoffice/auth/session/renew')) return { body: renewalMetadata() }
    businessCalls++
    if (businessCalls === 1) return { status: 401, body: { detail: { code: 'access_token_expired' } } }
    return { body: { user: { id: 42 } } }
  })

  assert.deepEqual(await harness.api('/backoffice/auth/me', { method: 'GET' }), { user: { id: 42 } })
  assert.equal(businessCalls, 2)
  assert.equal(harness.calls.length, 3)
  const renewal = harness.calls.find(call => call.request.endsWith('/backoffice/auth/session/renew'))
  assert.equal(renewal.headers.get('X-Expected-Principal'), 'admin:42')
  assert.equal(renewal.headers.get('X-Refresh-Id'), '00000000-0000-4000-8000-000000000002')
  assert.equal(harness.leases.length, 1)
  assert.equal(harness.leases[0].principalId, 42)
})

test('real ofetch refreshes admin access but never replays an expired mutation', async () => {
  let mutationCalls = 0
  const harness = makeApi(async call => {
    if (call.request.endsWith('/backoffice/auth/session/renew')) return { body: renewalMetadata() }
    mutationCalls++
    return { status: 401, body: { detail: { code: 'access_token_expired' } } }
  })

  await assert.rejects(harness.api('/backoffice/users/42/roles', { method: 'POST', body: { role: 'editor' } }), /Сесію оновлено\. Повторіть операцію\./)
  assert.equal(mutationCalls, 1)
  assert.equal(harness.calls.filter(call => call.request.endsWith('/backoffice/auth/session/renew')).length, 1)
  assert.equal(harness.auth.sessionStatus, 'authenticated')
})

test('admin principal probe remains unbound through ofetch cloning and handles 409 without replay', async () => {
  const harness = makeApi(async call => {
    if (call.request.endsWith('/backoffice/auth/session/renew')) {
      return { status: 409, body: { detail: 'principal_context_changed' } }
    }
    return { status: 401, body: { detail: { code: 'access_token_expired' } } }
  })
  harness.auth.principalCheckInProgress = true
  harness.auth.pendingPrincipalChange = { status: 'changed', principalId: 99 }

  await assert.rejects(harness.api('/backoffice/auth/me', { method: 'GET' }), error => error.response?.status === 409)
  const renewal = harness.calls.find(call => call.request.endsWith('/backoffice/auth/session/renew'))
  assert.equal(harness.calls.filter(call => call.request.endsWith('/backoffice/auth/me')).length, 1)
  assert.equal(renewal.headers.has('X-Expected-Principal'), false)
  assert.equal(harness.leases.length, 0)
})

test('cold admin bootstrap renews an expired cookie from its active session check', async () => {
  let meCalls = 0
  const harness = makeApi(async call => {
    if (call.request.endsWith('/backoffice/auth/session/renew')) return { body: renewalMetadata() }
    if (++meCalls === 1) return { status: 401, body: { detail: { code: 'access_token_expired' } } }
    return { body: { id: 42 }, headers: { 'X-Session-Generation': 'f'.repeat(32) } }
  })
  harness.auth.user = null
  harness.auth.sessionStatus = 'checking'
  harness.auth.initialSessionBootstrap = true
  const gate = installSessionGate(harness)

  assert.deepEqual(await gate.runSessionRevalidation(harness.owner, false, () => harness.api('/backoffice/auth/me', { method: 'GET' })), { id: 42 })
  assert.equal(meCalls, 2)
  const renewal = harness.calls.find(call => call.request.endsWith('/backoffice/auth/session/renew'))
  assert.ok(renewal)
  assert.equal(renewal.headers.has('X-Expected-Principal'), false)
  assert.equal(harness.calls.length, 3)
  assert.deepEqual(harness.binds, [{ principalId: 42, sessionGeneration: 'f'.repeat(32) }])
})

test('a fresh admin profile response adopts matching shared renewal metadata before coordinator startup', async () => {
  const metadata = renewalMetadata()
  const harness = makeApi(async () => ({
    body: { id: 42 },
    headers: { 'X-Session-Generation': metadata.session_generation },
  }), { sharedMetadata: metadata })
  harness.auth.user = null
  harness.auth.sessionStatus = 'checking'
  harness.auth.initialSessionBootstrap = true

  assert.deepEqual(await harness.api('/backoffice/auth/me', { method: 'GET' }), { id: 42 })
  assert.equal(harness.calls.length, 1)
  assert.equal(harness.calls[0].request.endsWith('/backoffice/auth/me'), true)
  assert.deepEqual(harness.leases, [{ principalId: 42, response: metadata, publish: false }])
  assert.deepEqual(harness.binds, [])
})

test('successful admin logout clears the local access lease', async () => {
  const harness = makeApi(async () => ({ body: {} }))

  await harness.api('/backoffice/auth/session', { method: 'DELETE' })
  assert.deepEqual(harness.clears, [undefined])
})

test('an admin request is discarded if its principal changes while it waits for the refresh lock', async () => {
  let releaseLock
  let enteredLock
  const lockStarted = new Promise(resolve => { enteredLock = resolve })
  const lock = new Promise(resolve => { releaseLock = resolve })
  const harness = makeApi(async () => ({ body: {} }), {
    accessLease: { principalId: 42, accessExpiresAt: Date.now() + 1000, sessionGeneration: 'f'.repeat(32), observedAt: Date.now() },
    runSessionTransition: async (_owner, operation) => { enteredLock(); await lock; return operation() },
  })

  const request = harness.api('/backoffice/users/42', { method: 'GET' })
  await lockStarted
  harness.auth.user = { id: 99 }
  harness.auth.sessionRevision++
  harness.auth.principalTransitionRevision++
  releaseLock()

  await assert.rejects(request, error => error.name === 'SessionPrincipalContextChangedError')
  assert.equal(harness.calls.length, 0)
})

test('an admin 401 recovery does not renew or replay after its principal changes under the lock', async () => {
  let releaseLock
  let enteredLock
  const lockStarted = new Promise(resolve => { enteredLock = resolve })
  const lock = new Promise(resolve => { releaseLock = resolve })
  const harness = makeApi(async call => call.request.endsWith('/backoffice/auth/session/renew')
    ? { body: renewalMetadata() }
    : { status: 401, body: { detail: { code: 'access_token_expired' } } }, {
    accessLease: { principalId: 42, accessExpiresAt: Date.now() + 60000, sessionGeneration: 'f'.repeat(32), observedAt: Date.now() },
    runSessionTransition: async (_owner, operation) => { enteredLock(); await lock; return operation() },
  })

  const request = harness.api('/backoffice/users/42', { method: 'GET' })
  await lockStarted
  harness.auth.user = { id: 99 }
  harness.auth.sessionRevision++
  harness.auth.principalTransitionRevision++
  releaseLock()

  await assert.rejects(request, error => error.name === 'SessionPrincipalContextChangedError')
  assert.equal(harness.calls.length, 1)
  assert.equal(harness.calls.some(call => call.request.endsWith('/backoffice/auth/session/renew')), false)
})

test('calendar booking POST is discarded if its principal changes while it waits for the refresh lock', async () => {
  let releaseLock
  let enteredLock
  const lockStarted = new Promise(resolve => { enteredLock = resolve })
  const lock = new Promise(resolve => { releaseLock = resolve })
  const harness = makeApi(async () => ({ body: {} }), {
    accessLease: { principalId: 42, accessExpiresAt: Date.now() + 1000, sessionGeneration: 'f'.repeat(32), observedAt: Date.now() },
    runSessionTransition: async (_owner, operation) => { enteredLock(); await lock; return operation() },
  })

  const request = harness.api('/backoffice/bookings', { method: 'POST', body: { master_id: 7 } })
  await lockStarted
  harness.auth.user = { id: 99 }
  harness.auth.sessionRevision++
  harness.auth.principalTransitionRevision++
  releaseLock()

  await assert.rejects(request, error => error.name === 'SessionPrincipalContextChangedError')
  assert.equal(harness.calls.length, 0)
})

test('calendar booking 409 keeps its expected principal and never replays POST', async () => {
  const harness = makeApi(async () => ({ status: 409, body: { detail: 'principal_context_changed' } }))
  await assert.rejects(harness.api('/backoffice/bookings', { method: 'POST', body: { master_id: 7 } }), error => error.response?.status === 409)
  assert.equal(harness.calls.length, 1)
  assert.equal(new Headers(harness.calls[0].headers).get('X-Expected-Principal'), 'admin:42')
})
