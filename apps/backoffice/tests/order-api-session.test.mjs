import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

const compile = code => ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.None } }).outputText
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
const authSource = readFileSync(new URL('../stores/auth.ts', import.meta.url), 'utf8').replace(/^import .*sessionSync.*\n/m, '').replace('export const useAuthStore', 'const useAuthStore')
const apiSource = readFileSync(new URL('../composables/useApi.ts', import.meta.url), 'utf8').replace('export const useApi', 'const useApi')

const loadAuth = api => {
  const broadcasts = []
  const context = vm.createContext({ useBackofficeApi: () => api, navigateTo: async path => path, broadcastBackofficeSessionChange: () => broadcasts.push('changed') })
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
  vm.runInContext(compile(authSource), context)
  context.auth = context.makeStore(context.authDefinition)
  context.broadcasts = broadcasts
  return context
}

const loadApi = ({ auth, request, navigator = undefined }) => {
  const redirects = []
  const context = vm.createContext({
    Headers,
    exports: {},
    navigator,
    useRuntimeConfig: () => ({ public: { apiBase: '/api/v1' } }),
    useAuthStore: () => auth,
    navigateTo: async path => { redirects.push(path); return path },
    $fetch: { create: config => async (url, options = {}) => {
      const merged = { ...config, ...options }
      config.onRequest({ options: merged })
      return request(url, merged)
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
    await assert.rejects(pending, error => error === failure)
    assert.equal(sent.length, 1)
    assert.equal(sent[0].credentials, 'same-origin')
    assert.equal(new Headers(sent[0].headers).has('Authorization'), false)
    assert.deepEqual(transport.redirects, [])
    assert.equal(auth.user.id, sameActor ? 1 : 2)
  })
}

test('a current 401 clears the cookie-backed UI session without retrying the command', async () => {
  let requests = 0
  const auth = { user: { id: 1 }, sessionRevision: 2, clearSession() { this.user = null; this.sessionRevision++ } }
  const failure = { response: { status: 401 } }
  const transport = loadApi({ auth, request: async () => { requests++; throw failure } })
  await assert.rejects(transport.api('/backoffice/orders/1/complete', { method: 'POST' }), error => error === failure)
  assert.equal(requests, 1)
  assert.equal(auth.user, null)
  assert.deepEqual(transport.redirects, ['/login'])
})

test('login establishes an HttpOnly cookie session and restores identity through /me', async () => {
  const calls = []
  const user = { id: 3, email: 'fixture@example.invalid', is_active: true, is_superuser: false }
  const api = {
    createSession: async (...args) => { calls.push(['createSession', ...args]) },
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

test('a newer cross-tab check invalidates an older response before it can restore a different admin', async () => {
  const first = deferred(), second = deferred()
  let requests = 0
  const context = loadAuth({ me: () => (++requests === 1 ? first.promise : second.promise) })
  const auth = context.auth
  auth.user = { id: 1, email: 'a@example.invalid' }
  auth.initialized = true
  auth.sessionStatus = 'authenticated'

  const staleCheck = auth.revalidateFromAnotherTab()
  assert.equal(auth.user, null)
  assert.equal(auth.initialized, false)
  const latestCheck = auth.revalidateFromAnotherTab()
  assert.equal(requests, 2)

  first.resolve({ id: 1, email: 'a@example.invalid' })
  await staleCheck
  assert.equal(auth.user, null)
  second.resolve({ id: 2, email: 'b@example.invalid' })
  await latestCheck

  assert.equal(auth.user.id, 2)
  assert.equal(auth.sessionStatus, 'authenticated')
  assert.deepEqual(context.broadcasts, [])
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
