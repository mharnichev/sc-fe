import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript-test-api'

const compile = code => ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.None } }).outputText
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
const transitionSource = readFileSync(new URL('../../../packages/shared-utils/src/sessionTransitionGate.ts', import.meta.url), 'utf8').replace(/^export (const|class) /gm, '$1 ')
const authSource = readFileSync(new URL('../stores/auth.ts', import.meta.url), 'utf8')
  .replace(/^import .*sessionSync.*\n/m, '')
  .replace(/^import .*sessionRefreshState.*\n/m, '')
  .replace(/^import .*shared-utils.*\n/m, '')
  .replace('export const useAuthStore', 'const useAuthStore')
const apiSource = readFileSync(new URL('../composables/useApi.ts', import.meta.url), 'utf8')
  .replace(/^import .*shared-utils.*\n/m, '')
  .replace(/^import .*sessionRefreshState.*\n/m, '')
  .replaceAll('import.meta.client', 'true')
  .replace('export const useApi', 'const useApi')

const loadAuth = (api, locks = { request: async (_name, _options, callback) => callback() }) => {
  const broadcasts = []
  const nuxtApp = {}
  const context = vm.createContext({ AbortController, setTimeout, clearTimeout, queueMicrotask, navigator: { locks }, useNuxtApp: () => nuxtApp, useBackofficeApi: () => api, useApi: () => async () => api.me(), navigateTo: async path => path, broadcastBackofficeSessionChange: () => broadcasts.push('changed'), clearAdminSessionAccessLease: () => {}, clearPendingAdminRefreshId: () => {}, setAdminSessionAccessLease: () => {}, updateAdminSessionServerTime: () => {} })
  context.exports = {}
  context.makeStore = definition => {
    const store = definition.state()
    for (const [name, action] of Object.entries(definition.actions)) store[name] = action.bind(store)
    for (const [name, getter] of Object.entries(definition.getters || {})) Object.defineProperty(store, name, { get: () => getter(store) })
    return store
  }
  context.defineStore = (_id, definition) => {
    context.authDefinition = definition
    return () => context.makeStore(definition)
  }
  vm.runInContext(compile(`${transitionSource}\n${authSource}`), context)
  context.auth = context.makeStore(context.authDefinition)
  context.broadcasts = broadcasts
  context.nuxtApp = nuxtApp
  return context
}

const loadApi = ({ auth, request, navigator = undefined }) => {
  const redirects = []
  const nuxtApp = {}
  const context = vm.createContext({
    Headers,
    URL,
    AbortController,
    document: { visibilityState: 'visible', hasFocus: () => true },
    SessionPrincipalContextChangedError: class SessionPrincipalContextChangedError extends Error { constructor() { super(); this.name = 'SessionPrincipalContextChangedError' } },
    exports: {},
    navigator: navigator || { onLine: true, locks: { request: async (_name, _options, callback) => callback() } },
    useNuxtApp: () => nuxtApp,
    runSessionTransition: async (_owner, operation) => operation(),
    getSessionRevalidationTransition: () => null,
    useRuntimeConfig: () => ({ public: { apiBase: '/api/v1' } }),
    useAuthStore: () => auth,
    getAdminSessionAccessLease: () => null,
    getAdminSessionClockNow: () => Date.now(),
    getPendingAdminRefreshId: () => '00000000-0000-4000-8000-000000000003',
    getSharedAdminSessionRenewalMetadata: () => null,
    hasRecentTrustedSessionActivity: () => false,
    bindAdminSessionAccessLease: () => null,
    setAdminSessionAccessLease: () => null,
    clearAdminSessionAccessLease: () => {},
    clearPendingAdminRefreshId: () => {},
    updateAdminSessionServerTime: () => {},
    navigateTo: async path => { redirects.push(path); return path },
    $fetch: { create: config => async (url, options = {}) => {
      const merged = { ...config, ...options }
      await config.onRequest({ request: url, options: merged })
      try {
        const response = await request(url, merged)
        await config.onResponse?.({ options: merged, response })
        return response
      }
      catch (cause) {
        try {
          await config.onResponseError?.({ options: merged, response: cause.response || { status: 500 } })
        }
        catch (hookError) {
          throw hookError
        }
        throw cause
      }
    } },
  })
  vm.runInContext(compile(apiSource) + '\nglobalThis.useApi = useApi', context)
  return { api: context.useApi(), redirects }
}

for (const sameActor of [false, true]) {
  test(`a late 401 cannot clear a newer cookie session (${sameActor ? 'same user' : 'different user'})`, async () => {
    const first = deferred(), sent = []
    const auth = { user: { id: 1 }, sessionRevision: 1, clearSession() { this.user = null; this.sessionRevision++ } }
    const transport = loadApi({ auth, request: (_url, options) => { sent.push(options); return first.promise } })
    const pending = transport.api('/backoffice/shop/checkbox/documents/1/process', { method: 'POST', headers: { 'Idempotency-Key': 'original' } })
    auth.sessionRevision++
    auth.user = { id: sameActor ? 1 : 2 }
    const failure = { response: { status: 401 } }
    first.reject(failure)
    await assert.rejects(pending, error => error.name === 'SessionPrincipalContextChangedError')
    assert.equal(sent.length, 1)
    assert.equal(sent[0].credentials, 'same-origin')
    assert.equal(sent[0].retry, 0)
    assert.equal(new Headers(sent[0].headers).get('X-Expected-Principal'), 'admin:1')
    assert.equal(new Headers(sent[0].headers).has('Authorization'), false)
    assert.deepEqual(transport.redirects, [])
    assert.equal(auth.user.id, sameActor ? 1 : 2)
  })
}

test('a current 401 retains the old principal behind a confirmation guard without replaying the command', async () => {
  let requests = 0
  const auth = {
    user: { id: 1 }, sessionRevision: 2, principalTransitionRevision: 3,
    handlePrincipalContextChanged() {
      this.principalTransitionRevision++
      this.pendingPrincipalChange = { status: 'changed', principalId: null, error: '' }
      return Promise.resolve()
    },
  }
  const failure = { response: { status: 401 } }
  const transport = loadApi({ auth, request: async () => { requests++; throw failure } })
  await assert.rejects(transport.api('/backoffice/orders/1/complete', { method: 'POST' }), error => error.name === 'SessionPrincipalContextChangedError')
  assert.equal(requests, 1)
  assert.equal(auth.user.id, 1)
  assert.equal(auth.pendingPrincipalChange.principalId, null)
  assert.deepEqual(transport.redirects, [])
})

test('a late successful response for A is rejected after A→B begins, with no request replay', async () => {
  const response = deferred()
  let requests = 0
  const auth = {
    user: { id: 1 }, sessionRevision: 4, principalTransitionRevision: 8,
    pendingPrincipalChange: null, principalCheckInProgress: false,
    clearSession() { this.user = null; this.sessionRevision++ },
  }
  const transport = loadApi({ auth, request: async (_url, options) => { requests++; assert.equal(new Headers(options.headers).get('X-Expected-Principal'), 'admin:1'); return response.promise } })
  const operation = transport.api('/backoffice/orders/1', { method: 'GET' })
  await new Promise(resolve => setImmediate(resolve))
  auth.principalTransitionRevision++
  auth.pendingPrincipalChange = { status: 'changed', principalId: 2, error: '' }
  response.resolve({ id: 1, private_note: 'A-only' })
  await assert.rejects(operation, error => error.name === 'SessionPrincipalContextChangedError')
  assert.equal(requests, 1)
})

test('login establishes an HttpOnly cookie session and restores identity through /me', async () => {
  const calls = []
  const user = { id: 3, email: 'fixture@example.invalid', is_active: true, is_superuser: false }
  const sessionMetadata = {
    next_step: 'authenticated',
    server_time: new Date().toISOString(),
    access_expires_at: new Date(Date.now() + 4 * 60 * 1000).toISOString(),
    idle_expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
    absolute_expires_at: new Date(Date.now() + 30 * 86400000).toISOString(),
    session_generation: 'a'.repeat(32),
  }
  const api = {
    createSession: async (...args) => { calls.push(['createSession', ...args]); return sessionMetadata },
    me: async () => { calls.push(['me']); return user },
  }
  const context = loadAuth(api)
  await context.auth.login('fixture@example.invalid', 'fixture-only')
  assert.deepEqual(calls, [['createSession', 'fixture@example.invalid', 'fixture-only'], ['me']])
  assert.equal(context.auth.user, user)
  assert.equal(context.auth.isAuthenticated, true)
  assert.equal(context.auth.sessionStatus, 'authenticated')
  assert.equal('accessToken' in context.auth, false)
  assert.equal('refreshToken' in context.auth, false)
})

test('required authenticator login stays anonymous until the challenge is verified', async () => {
  const calls = []
  const user = { id: 4, email: 'mfa@example.invalid', is_active: true, is_superuser: false }
  const authenticated = {
    next_step: 'authenticated',
    server_time: new Date().toISOString(),
    access_expires_at: new Date(Date.now() + 4 * 60 * 1000).toISOString(),
    idle_expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
    absolute_expires_at: new Date(Date.now() + 30 * 86400000).toISOString(),
    session_generation: 'd'.repeat(32),
  }
  const api = {
    createSession: async (...args) => { calls.push(['createSession', ...args]); return { next_step: 'totp_code', challenge_expires_at: new Date(Date.now() + 300000).toISOString() } },
    verifySessionTotp: async code => { calls.push(['verifySessionTotp', code]); return authenticated },
    me: async () => { calls.push(['me']); return user },
  }
  const context = loadAuth(api)

  const challenged = await context.auth.login('mfa@example.invalid', 'fixture-password')
  assert.equal(challenged.nextStep, 'totp_code')
  assert.equal(context.auth.user, null)
  assert.equal(context.auth.sessionStatus, 'anonymous')
  const verified = await context.auth.verifyTotp('123456')
  assert.equal(verified.nextStep, 'authenticated')
  assert.deepEqual(calls, [
    ['createSession', 'mfa@example.invalid', 'fixture-password'],
    ['verifySessionTotp', '123456'],
    ['me'],
  ])
  assert.equal(context.auth.user, user)
  assert.equal(context.auth.sessionStatus, 'authenticated')
})

test('required authenticator enrollment completes before creating an admin session', async () => {
  const calls = []
  const user = { id: 5, email: 'setup@example.invalid', is_active: true, is_superuser: false }
  const authenticated = {
    next_step: 'authenticated',
    server_time: new Date().toISOString(),
    access_expires_at: new Date(Date.now() + 4 * 60 * 1000).toISOString(),
    idle_expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
    absolute_expires_at: new Date(Date.now() + 30 * 86400000).toISOString(),
    session_generation: 'e'.repeat(32),
  }
  const api = {
    createSession: async () => ({ next_step: 'totp_setup', challenge_expires_at: new Date(Date.now() + 300000).toISOString() }),
    beginSessionTotpSetup: async () => { calls.push('begin setup'); return { secret: 'JBSWY3DPEHPK3PXP', otpauth_uri: 'otpauth://totp/Soul%20Cuts:test' } },
    confirmSessionTotpSetup: async code => { calls.push(['confirm setup', code]); return authenticated },
    me: async () => { calls.push('me'); return user },
  }
  const context = loadAuth(api)

  const challenged = await context.auth.login('setup@example.invalid', 'fixture-password')
  assert.equal(challenged.nextStep, 'totp_setup')
  assert.equal(challenged.setupSecret, 'JBSWY3DPEHPK3PXP')
  assert.equal(context.auth.user, null)
  const verified = await context.auth.confirmTotpSetup('654321')
  assert.equal(verified.nextStep, 'authenticated')
  assert.deepEqual(calls, ['begin setup', ['confirm setup', '654321'], 'me'])
  assert.equal(context.auth.user, user)
})

test('session revalidation from another store wrapper waits for admin login to finish', async () => {
  const events = []
  let context, revalidation
  const user = { id: 8, email: 'b@example.invalid', is_active: true, is_superuser: false }
  const api = {
    createSession: async () => {
      events.push('login-start')
      revalidation = context.authDefinition.actions.revalidateSession.call(context.revalidationStore)
      return { next_step: 'authenticated', server_time: new Date().toISOString(), access_expires_at: new Date(Date.now() + 4 * 60 * 1000).toISOString(), idle_expires_at: new Date(Date.now() + 7 * 86400000).toISOString(), absolute_expires_at: new Date(Date.now() + 30 * 86400000).toISOString(), session_generation: 'b'.repeat(32) }
    },
    me: async () => { events.push(events.includes('login-me') ? 'revalidation-me' : 'login-me'); return user },
  }
  context = loadAuth(api)
  const wrap = () => new Proxy(context.auth, {
    get: (target, key) => Reflect.get(target, key, target),
    set: (target, key, value) => Reflect.set(target, key, value, target),
  })
  const loginStore = wrap()
  context.revalidationStore = wrap()
  assert.notEqual(loginStore, context.revalidationStore)

  await context.authDefinition.actions.login.call(loginStore, 'b@example.invalid', 'fixture-only')
  await revalidation
  assert.deepEqual(events, ['login-start', 'login-me', 'revalidation-me'])
  assert.equal(context.auth.user.id, 8)
  assert.equal(context.auth.pendingPrincipalChange, null)
})

test('startup checks /me; an offline check preserves only this tab’s current identity', async () => {
  const cachedUser = { id: 4, email: 'cached@example.invalid', is_active: true, is_superuser: false }
  const context = loadAuth({ me: async () => { throw new Error('offline') } })
  context.auth.user = cachedUser
  await context.auth.init()
  assert.equal(context.auth.user, cachedUser)
  assert.equal(context.auth.sessionStatus, 'offline')
  assert.equal(context.auth.initialized, true)
})

test('concurrent startup checks stay scoped to each store instance', async () => {
  const first = deferred(), second = deferred()
  let requests = 0
  const api = { me: () => (++requests === 1 ? first.promise : second.promise) }
  const context = loadAuth(api)
  const firstStore = context.auth
  const secondStore = context.makeStore(context.authDefinition)
  const one = firstStore.init()
  const two = secondStore.init()
  assert.equal(requests, 2)
  first.resolve({ id: 1 }); second.resolve({ id: 2 })
  await Promise.all([one, two])
  assert.equal(firstStore.user.id, 1)
  assert.equal(secondStore.user.id, 2)
})

test('cross-tab account changes keep admin A and track the latest principal without accepting it', async () => {
  const first = deferred(), second = deferred(), third = deferred()
  let requests = 0
  const context = loadAuth({ me: () => (++requests === 1 ? first.promise : requests === 2 ? second.promise : third.promise) })
  const auth = context.auth
  auth.user = { id: 1, email: 'a@example.invalid' }
  auth.initialized = true
  auth.sessionStatus = 'authenticated'

  const staleCheck = auth.revalidateFromAnotherTab()
  assert.equal(auth.user.id, 1)
  assert.equal(auth.pendingPrincipalChange.status, 'checking')
  assert.equal(auth.initialized, true)
  const latestCheck = auth.revalidateFromAnotherTab()
  assert.equal(requests, 2)

  first.resolve({ id: 1, email: 'a@example.invalid' })
  await staleCheck
  assert.equal(auth.user.id, 1)
  second.resolve({ id: 2, email: 'b@example.invalid' })
  await latestCheck

  assert.equal(auth.user.id, 1)
  assert.equal(auth.pendingPrincipalChange.status, 'changed')
  assert.equal(auth.pendingPrincipalChange.principalId, 2)
  assert.equal(auth.sessionStatus, 'authenticated')
  assert.deepEqual(context.broadcasts, [])

  const newestCheck = auth.revalidateFromAnotherTab()
  third.resolve({ id: 3, email: 'c@example.invalid' })
  await newestCheck
  assert.equal(auth.user.id, 1)
  assert.equal(auth.pendingPrincipalChange.principalId, 3)
})

test('logout clears the local identity only after server revocation succeeds', async () => {
  const pending = deferred()
  const api = { deleteSession: () => pending.promise }
  const context = loadAuth(api)
  context.auth.user = { id: 8 }
  context.auth.sessionStatus = 'authenticated'
  const operation = context.auth.logout()
  assert.equal(context.auth.user.id, 8)
  pending.resolve()
  await operation
  assert.equal(context.auth.user, null)
  assert.equal(context.auth.sessionStatus, 'anonymous')
})

test('logout 403 preserves the session and surfaces an error to its caller', async () => {
  const failure = { response: { status: 403 } }
  const context = loadAuth({ deleteSession: async () => { throw failure } })
  const user = { id: 9 }
  context.auth.user = user
  context.auth.sessionStatus = 'authenticated'
  await assert.rejects(context.auth.logout(), error => error === failure)
  assert.equal(context.auth.user, user)
  assert.equal(context.auth.sessionStatus, 'offline')
})

test('cookie login and logout stop before network when Web Locks are unavailable', async () => {
  const calls = []
  const api = {
    createSession: async (...args) => { calls.push(['createSession', ...args]) },
    deleteSession: async () => { calls.push(['deleteSession']) },
    me: async () => ({ id: 8 }),
  }
  const context = loadAuth(api, {})
  await assert.rejects(context.auth.login('admin@example.invalid', 'fixture-only'), error => error.name === 'SessionTransitionLockUnavailableError')
  assert.deepEqual(calls, [])

  context.auth.user = { id: 8 }
  context.auth.sessionStatus = 'authenticated'
  await assert.rejects(context.auth.logout(), error => error.name === 'SessionTransitionLockUnavailableError')
  assert.deepEqual(calls, [])
  assert.equal(context.auth.user.id, 8)
})

test('a principal mismatch raised during login waits until the locked transition finishes', async () => {
  let context, mismatch
  const calls = []
  const userB = { id: 8, email: 'b@example.invalid', is_active: true, is_superuser: false }
  const api = {
    createSession: async () => {
      const revision = context.auth.sessionRevision
      mismatch = context.auth.handlePrincipalContextChanged()
      assert.equal(context.auth.sessionRevision, revision)
      return { next_step: 'authenticated', server_time: new Date().toISOString(), access_expires_at: new Date(Date.now() + 4 * 60 * 1000).toISOString(), idle_expires_at: new Date(Date.now() + 7 * 86400000).toISOString(), absolute_expires_at: new Date(Date.now() + 30 * 86400000).toISOString(), session_generation: 'c'.repeat(32) }
    },
    me: async () => { calls.push('me'); return userB },
  }
  context = loadAuth(api)

  await context.auth.login('b@example.invalid', 'fixture-only')
  await mismatch
  assert.equal(context.auth.user.id, 8)
  assert.equal(context.auth.pendingPrincipalChange, null)
  assert.equal(context.auth.sessionStatus, 'authenticated')
  assert.deepEqual(calls, ['me', 'me'])
})

test('a logout binding mismatch revalidates after the locked transition without clearing the new admin', async () => {
  let context, mismatch
  const userB = { id: 8, email: 'b@example.invalid', is_active: true, is_superuser: false }
  const api = {
    deleteSession: async () => {
      mismatch = context.auth.handlePrincipalContextChanged()
      throw { response: { status: 409, _data: { detail: 'principal_context_changed' } } }
    },
    me: async () => userB,
  }
  context = loadAuth(api)
  context.auth.user = { id: 7, email: 'a@example.invalid', is_active: true, is_superuser: false }
  context.auth.sessionStatus = 'authenticated'

  await assert.rejects(context.auth.logout(), error => error.response.status === 409)
  await mismatch
  assert.equal(context.auth.user.id, 7)
  assert.equal(context.auth.pendingPrincipalChange.principalId, 8)
  assert.equal(context.auth.sessionStatus, 'offline')
})

test('admin confirmation rechecks the candidate under Web Locks and requires a second confirmation after B→C', async () => {
  const candidates = [
    { id: 3, email: 'c@example.invalid' },
    { id: 3, email: 'c@example.invalid' },
    { id: 3, email: 'c@example.invalid' },
  ]
  let requests = 0
  const context = loadAuth({ me: async () => { requests++; return candidates.shift() } })
  const auth = context.auth
  auth.user = { id: 1, email: 'a@example.invalid' }
  auth.sessionStatus = 'authenticated'
  auth.pendingPrincipalChange = { status: 'changed', principalId: 2, error: '' }

  assert.equal(await auth.acceptPendingPrincipalChange(), 'retry')
  assert.equal(auth.user.id, 1)
  assert.equal(auth.pendingPrincipalChange.principalId, 3)
  assert.equal(auth.pendingPrincipalChange.status, 'error')

  await auth.revalidateFromAnotherTab()
  assert.equal(auth.user.id, 1)
  assert.equal(auth.pendingPrincipalChange.principalId, 3)
  assert.equal(auth.pendingPrincipalChange.status, 'changed')
  assert.equal(await auth.acceptPendingPrincipalChange(), 'changed')
  assert.equal(requests, 3)
  assert.equal(auth.user.id, 1)
})

test('API requests use same-origin cookies, no Authorization token, no caching or retries', async () => {
  let sent
  const auth = { user: { id: 1 }, sessionRevision: 1, clearSession() {} }
  const transport = loadApi({ auth, request: async (_url, options) => { sent = options; return { id: 12 } } })
  await transport.api('/backoffice/bookings', { method: 'GET' })
  assert.equal(sent.baseURL, '/api/v1')
  assert.equal(sent.credentials, 'same-origin')
  assert.equal(sent.cache, 'no-store')
  assert.equal(sent.retry, 0)
  assert.equal(new Headers(sent.headers).has('Authorization'), false)
})

test('offline API requests fail before transport', async () => {
  let sent = 0
  const auth = { sessionRevision: 1, user: { id: 1 }, clearSession() {} }
  const transport = loadApi({ auth, navigator: { onLine: false }, request: async () => { sent++; return {} } })
  await assert.rejects(transport.api('/backoffice/bookings', { method: 'POST' }), /Зміни не надіслано/)
  assert.equal(sent, 0)
})

test('bootstrap /me is unbound until an admin identity is known', async () => {
  const sent = []
  const auth = { user: null, sessionStatus: 'checking', initialSessionBootstrap: true, sessionRevision: 0 }
  const transport = loadApi({ auth, request: async (_url, options) => { sent.push(options); return { id: 8 } } })
  await transport.api('/backoffice/auth/me')
  assert.equal(new Headers(sent[0].headers).has('X-Expected-Principal'), false)
})

test('cookie-protected requests wait for bootstrap and fail closed for an anonymous admin', async () => {
  const sent = []
  const auth = {
    user: null,
    sessionStatus: 'checking',
    initialSessionBootstrap: true,
    sessionRevision: 0,
    async revalidateSession() { this.user = { id: 8 }; this.sessionStatus = 'authenticated' },
  }
  const transport = loadApi({ auth, request: async (_url, options) => { sent.push(options); return {} } })
  await transport.api('/backoffice/orders')
  assert.equal(new Headers(sent[0].headers).get('X-Expected-Principal'), 'admin:8')

  auth.user = null
  auth.sessionStatus = 'anonymous'
  await assert.rejects(transport.api('/backoffice/orders'), /Запит не надіслано/)
  assert.equal(sent.length, 1)
})

test('an A action is rejected if the awaited bootstrap changes state to B', async () => {
  const checkStarted = deferred(), check = deferred()
  let requests = 0
  const auth = {
    user: { id: 1 }, sessionStatus: 'checking', initialSessionBootstrap: true, sessionRevision: 4, principalTransitionRevision: 9,
    async revalidateSession() { checkStarted.resolve(); return check.promise },
  }
  const transport = loadApi({ auth, request: async () => { requests++; return {} } })
  const action = transport.api('/backoffice/orders/1/complete', { method: 'POST' })
  await checkStarted.promise
  auth.user = { id: 2 }
  auth.sessionRevision++
  auth.principalTransitionRevision++
  auth.sessionStatus = 'authenticated'
  check.resolve()

  await assert.rejects(action, error => error.name === 'SessionPrincipalContextChangedError')
  assert.equal(requests, 0)
})

test('a stale admin action during post-mismatch revalidation is rejected before bootstrap', async () => {
  let revalidations = 0, requests = 0
  const auth = {
    user: null,
    sessionStatus: 'checking',
    initialSessionBootstrap: false,
    sessionRevision: 5,
    principalTransitionRevision: 10,
    async revalidateSession() { revalidations++; this.user = { id: 2 }; this.sessionStatus = 'authenticated' },
  }
  const transport = loadApi({ auth, request: async () => { requests++; return {} } })

  await assert.rejects(transport.api('/backoffice/orders/1/complete', { method: 'POST' }), error => error.name === 'SessionPrincipalContextChangedError')
  assert.equal(revalidations, 0)
  assert.equal(requests, 0)
})

test('principal mismatch invalidates locally and never replays the operation', async () => {
  let requests = 0, revalidations = 0
  const auth = {
    user: { id: 8 }, sessionStatus: 'authenticated', sessionRevision: 1,
    clearSession() { this.user = null; this.sessionRevision++ },
    handlePrincipalContextChanged() { revalidations++; this.user = null; this.sessionStatus = 'checking'; return Promise.resolve() },
  }
  const failure = { response: { status: 409, _data: { detail: 'principal_context_changed' } } }
  const transport = loadApi({ auth, request: async () => { requests++; throw failure } })
  await assert.rejects(transport.api('/backoffice/orders/8/complete', { method: 'POST' }), error => error === failure)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(requests, 1)
  assert.equal(revalidations, 1)
  assert.equal(auth.user, null)
  assert.deepEqual(transport.redirects, [])
})
