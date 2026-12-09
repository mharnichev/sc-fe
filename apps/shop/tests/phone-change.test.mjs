import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import test from 'node:test'
import ts from 'typescript-test-api'

const source = readFileSync(new URL('../stores/customerAuth.ts', import.meta.url), 'utf8')
const sessionTransitionSource = readFileSync(new URL('../../../packages/shared-utils/src/sessionTransitionGate.ts', import.meta.url), 'utf8').replace(/^export (const|class) /gm, '$1 ')
const loadStore = (api, locks = { request: async (_name, _options, callback) => callback() }, commerceStores = {}) => {
  const nuxtApp = {}
  const apiPolicies = []
  const context = vm.createContext({
    navigator: { locks },
    AbortController,
    setTimeout,
    clearTimeout,
    queueMicrotask,
    useNuxtApp: () => nuxtApp,
    reportCommerceError: () => {},
    broadcastCustomerSessionChange: () => {},
    clearCustomerSessionAccessLease: () => {},
    clearPendingCustomerRefreshId: () => {},
    setCustomerSessionAccessLease: () => {},
    useApi: policy => { apiPolicies.push(policy); return api },
    useCartStore: () => commerceStores.cart ?? ({ prepareSession() {}, syncFromServer: async () => {}, mergeAnonymousIntoServer: async () => {} }),
    useFavoritesStore: () => commerceStores.favorites ?? ({ prepareSession() {}, syncFromServer: async () => {}, mergeAnonymousIntoServer: async () => {} }),
    defineStore: (_name, options) => {
      const store = options.state()
      for (const [name, action] of Object.entries(options.actions)) store[name] = action.bind(store)
      for (const [name, getter] of Object.entries(options.getters || {})) Object.defineProperty(store, name, { get: () => getter(store) })
      return () => store
    },
  })
  const storeSource = source
    .replace(/^import .*commerceTelemetry.*\n/m, '')
    .replace(/^import .*customerSessionSync.*\n/m, '')
    .replace(/^import .*shared-utils.*\n/m, '')
    .replace(/^import .*sessionRefreshState.*\n/m, '')
    .replace('export const', 'const')
  vm.runInContext(ts.transpileModule(`${sessionTransitionSource}\n${storeSource}`, {
    compilerOptions: { module: ts.ModuleKind.None },
  }).outputText.replace(/Object\.defineProperty\(exports[^\n]+\n/g, '') + '\nglobalThis.result = useCustomerAuthStore()', context)
  context.result.apiPolicies = apiPolicies
  return context.result
}

test('phone change uses the cookie session and keeps that session active', async () => {
  const calls = []
  const customer = { id: 7, phone: '+380990001234' }
  const store = loadStore(async (url, options) => {
    calls.push({ url, ...options })
    return url.endsWith('/confirm') ? customer : { retry_after_seconds: 30, sends_left_today: 2 }
  })
  store.setSession({ customer, is_new_customer: false, attempts_left_today: 4 })
  const sessionRevision = store.sessionRevision
  await store.requestPhoneChange(customer.phone)
  await store.confirmPhoneChange(customer.phone, '123456')
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    { url: '/public/customers/me/phone-change/request-otp', method: 'POST', body: { phone: customer.phone } },
    { url: '/public/customers/me/phone-change/confirm', method: 'POST', body: { phone: customer.phone, otp_code: '123456' }, cache: 'no-store' },
  ])
  assert.equal(store.sessionRevision, sessionRevision)
  assert.equal(store.isAuthenticated, true)
  assert.equal('accessToken' in store, false)
  assert.equal('tokenType' in store, false)
  assert.equal(store.customer, customer)
  assert.deepEqual(JSON.parse(JSON.stringify(store.apiPolicies.at(-1))), { sessionTransitionHeld: true })
})

test('OTP cart and favorites reconciliation runs after the cookie lock and preserves local rows on 409', async () => {
  let lockHeld = false
  let store
  const localRows = [{ product_id: 11, quantity: 3 }]
  const lock = { request: async (_name, _options, callback) => {
    lockHeld = true
    try { return await callback() }
    finally { lockHeld = false }
  } }
  const assertPostLoginPrincipal = () => {
    assert.equal(lockHeld, false)
    assert.equal(store.customer.id, 7)
    assert.equal(store.sessionRevision, 1)
  }
  const cart = {
    prepareSession() {},
    items: localRows,
    async syncFromServer() { assertPostLoginPrincipal(); throw { response: { status: 409 } } },
  }
  const favorites = {
    prepareSession() {},
    async mergeAnonymousIntoServer() { assertPostLoginPrincipal(); throw { response: { status: 409 } } },
  }
  store = loadStore(async url => {
    assert.equal(lockHeld, true)
    assert.equal(url, '/public/customers/auth/verify-session')
    return {
      customer: { id: 7, phone: '+380990001234' },
      is_new_customer: false,
      attempts_left_today: 4,
      server_time: '2026-12-08T12:00:00Z',
      access_expires_at: '2026-12-08T12:15:00Z',
      idle_expires_at: '2026-12-08T12:30:00Z',
      absolute_expires_at: '2027-12-08T12:00:00Z',
    }
  }, lock, { cart, favorites })

  await store.verifyOtp('+380990001234', '123456')

  assert.equal(lockHeld, false)
  assert.equal(store.customer.id, 7)
  assert.equal(store.sessionStatus, 'authenticated')
  assert.equal(store.error, '')
  assert.deepEqual(cart.items, localRows)
})

test('ordinary PATCH strips phone even from an untyped caller', async () => {
  let body
  const store = loadStore(async (_url, options) => { body = options.body; return { id: 7 } })
  await store.updateProfile({ phone: '+380990001234', name: 'Changed' })
  assert.equal('phone' in body, false)
  assert.equal(body.name, 'Changed')
})

test('logout revokes the browser session before clearing local identity', async () => {
  const calls = []
  const customer = { id: 7, phone: '+380990001234' }
  const store = loadStore(async (url, options) => { calls.push({ url, ...options }); return undefined })
  store.setSession({ customer, is_new_customer: false, attempts_left_today: 4 })
  await store.logout()
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [{ url: '/public/customers/auth/logout', method: 'POST', cache: 'no-store' }])
  assert.equal(store.customer, null)
  assert.equal(store.sessionStatus, 'anonymous')
})

test('failed logout keeps the current customer and exposes a retry error', async () => {
  const failure = { response: { status: 403 } }
  const store = loadStore(async () => { throw failure })
  const customer = { id: 7, phone: '+380990001234' }
  store.setSession({ customer, is_new_customer: false, attempts_left_today: 4 })
  await assert.rejects(store.logout(), error => error === failure)
  assert.equal(store.customer, customer)
  assert.equal(store.sessionStatus, 'offline')
  assert.equal(store.error, 'Не вдалося завершити сесію. Перевірте з’єднання та спробуйте ще раз.')
})

test('already-expired logout cookie clears the local identity', async () => {
  const store = loadStore(async () => { throw { response: { status: 401 } } })
  store.setSession({ customer: { id: 7, phone: '+380990001234' }, is_new_customer: false, attempts_left_today: 4 })
  await store.logout()
  assert.equal(store.customer, null)
  assert.equal(store.sessionStatus, 'anonymous')
})

test('login and logout stop before network when Web Locks are unavailable', async () => {
  const calls = []
  const store = loadStore(async (...args) => { calls.push(args) }, {})
  await assert.rejects(store.verifyOtp('+380990001234', '123456'), error => error.name === 'SessionTransitionLockUnavailableError')
  assert.equal(store.loading, false)
  assert.match(store.error, /не підтримує безпечне керування сесіями/i)

  store.setSession({ customer: { id: 7, phone: '+380990001234' }, is_new_customer: false, attempts_left_today: 4 })
  await assert.rejects(store.logout(), error => error.name === 'SessionTransitionLockUnavailableError')
  assert.equal(store.customer.id, 7)
  assert.equal(store.logoutPending, false)
  assert.match(store.error, /не підтримує безпечне керування сесіями/i)
  assert.deepEqual(calls, [])
})

test('a principal mismatch raised during OTP login waits until the transition finishes', async () => {
  let store, mismatch
  const calls = []
  const customerB = { id: 8, phone: '+380990008888' }
  const storeSession = { customer: customerB, is_new_customer: false, attempts_left_today: 4 }
  store = loadStore(async (url, options) => {
    calls.push(url)
    if (url.endsWith('/verify-session')) {
      const revision = store.sessionRevision
      mismatch = store.handlePrincipalContextChanged()
      assert.equal(store.sessionRevision, revision)
      assert.equal(store.customer.id, 7)
      return storeSession
    }
    if (url === '/public/customers/me') return customerB
    return undefined
  })
  store.setSession({ customer: { id: 7, phone: '+380990001234' }, is_new_customer: false, attempts_left_today: 4 })

  await store.verifyOtp('+380990001234', '123456')
  await mismatch
  assert.equal(store.customer.id, 8)
  assert.equal(store.sessionStatus, 'authenticated')
  assert.deepEqual(calls, ['/public/customers/auth/verify-session', '/public/customers/me'])
})

test('a logout binding mismatch keeps the current customer behind the principal-change guard', async () => {
  let store, mismatch
  const customerB = { id: 8, phone: '+380990008888' }
  store = loadStore(async (url) => {
    if (url.endsWith('/logout')) {
      mismatch = store.handlePrincipalContextChanged()
      throw { response: { status: 409, _data: { detail: 'principal_context_changed' } } }
    }
    if (url === '/public/customers/me') return customerB
  })
  store.setSession({ customer: { id: 7, phone: '+380990001234' }, is_new_customer: false, attempts_left_today: 4 })

  await assert.rejects(store.logout(), error => error.response?.status === 409 || error.name === 'ObsoleteCustomerSessionError')
  await mismatch
  assert.equal(store.customer.id, 7)
  assert.equal(store.pendingPrincipalChange.status, 'changed')
  assert.equal(store.pendingPrincipalChange.principalId, 8)
})

for (const status of [400, 401, 409, 422, 429, 503]) {
  test(`failed confirmation (${status}) preserves customer and session`, async () => {
    const error = { statusCode: status }
    const store = loadStore(async () => { throw error })
    const customer = { id: 7, phone: '+380990009999' }
    store.setSession({ customer, is_new_customer: false, attempts_left_today: 4 })
    const revision = store.sessionRevision
    await assert.rejects(store.confirmPhoneChange('+380990001234', '123456'), value => value === error)
    assert.equal(store.customer, customer)
    assert.equal(store.sessionRevision, revision)
    assert.equal(store.isAuthenticated, true)
  })
}

const deferred = () => {
  let resolve, reject
  const promise = new Promise((accept, fail) => { resolve = accept; reject = fail })
  return { promise, resolve, reject }
}
const customerA = { id: 7, phone: '+380990009999' }
const customerB = { id: 8, phone: '+380990008888' }
const obsoleteSession = error => error.name === 'ObsoleteCustomerSessionError' && error.statusCode === 401

for (const action of ['requestPhoneChange', 'confirmPhoneChange']) {
  for (const transition of ['logout', 'relogin-other', 'relogin-same', 'session-revision', 'identity-only']) {
    test(`${action} rejects obsolete success after ${transition}`, async () => {
      const pending = deferred()
      const store = loadStore(() => pending.promise)
      store.setSession({ customer: customerA, is_new_customer: false, attempts_left_today: 4 })
      const operation = store[action]('+380990001234', '123456')
      if (transition === 'logout') store.clearSession()
      if (transition === 'relogin-other') store.setSession({ customer: customerB, is_new_customer: false, attempts_left_today: 4 })
      if (transition === 'relogin-same') store.setSession({ customer: customerA, is_new_customer: false, attempts_left_today: 4 })
      if (transition === 'session-revision') store.sessionRevision++
      if (transition === 'identity-only') store.customer = customerB
      const expected = { customer: store.customer, revision: store.sessionRevision }
      pending.resolve(action === 'confirmPhoneChange' ? { ...customerA, phone: '+380990001234' } : { sends_left_today: 2 })
      await assert.rejects(operation, obsoleteSession)
      assert.equal(store.customer, expected.customer)
      assert.equal(store.sessionRevision, expected.revision)
      assert.equal(store.error, '')
    })
  }

  test(`${action} replaces stale network error with session-expired UI error`, async () => {
    const pending = deferred()
    const store = loadStore(() => pending.promise)
    store.setSession({ customer: customerA, is_new_customer: false, attempts_left_today: 4 })
    const operation = store[action]('+380990001234', '123456')
    store.clearSession()
    store.setSession({ customer: customerB, is_new_customer: false, attempts_left_today: 4 })
    pending.reject({ statusCode: 429 })
    await assert.rejects(operation, obsoleteSession)
    assert.equal(store.customer, customerB)
    assert.equal(store.customer.id, customerB.id)
  })

  test(`${action} rejects session change between settled-response microtasks`, async () => {
    const pending = deferred()
    const store = loadStore(() => pending.promise)
    store.setSession({ customer: customerA, is_new_customer: false, attempts_left_today: 4 })
    const operation = store[action]('+380990001234', '123456')
    pending.resolve(action === 'confirmPhoneChange' ? { ...customerA, phone: '+380990001234' } : { sends_left_today: 2 })
    queueMicrotask(() => {
      store.clearSession()
      store.setSession({ customer: customerB, is_new_customer: false, attempts_left_today: 4 })
    })
    await assert.rejects(operation, obsoleteSession)
    assert.equal(store.customer, customerB)
    assert.equal(store.customer.id, customerB.id)
  })
}

test('same-session customer refresh does not invalidate phone confirmation', async () => {
  const pending = deferred()
  const store = loadStore(() => pending.promise)
  store.setSession({ customer: customerA, is_new_customer: false, attempts_left_today: 4 })
  const operation = store.confirmPhoneChange('+380990001234', '123456')
  store.customer = { ...customerA, name: 'Refreshed' }
  const confirmed = { ...customerA, phone: '+380990001234' }
  pending.resolve(confirmed)
  assert.equal(await operation, confirmed)
  assert.equal(store.customer, confirmed)
  assert.equal(store.sessionStatus, 'authenticated')
})
