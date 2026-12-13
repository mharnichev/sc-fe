import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import vm from 'node:vm'
import test from 'node:test'
import ts from 'typescript-test-api'

const require = createRequire(import.meta.url)
const pinia = await import(pathToFileURL(require.resolve('pinia')).href)
let sequence = 0
const importSource = source => import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText).toString('base64')}#${sequence++}`)
const deferred = () => {
  let resolve, reject
  const promise = new Promise((accept, fail) => { resolve = accept; reject = fail })
  return { promise, resolve, reject }
}
const product = id => ({ id, name: `Product ${id}`, slug: `product-${id}`, price: '100', images: [], is_available_for_purchase: true })
const customer = id => ({ id, name: `Customer ${id}`, phone: '+380990000001' })
const session = id => ({ customer: customer(id), is_new_customer: false, attempts_left_today: 4 })
const obsolete = error => error.name === 'ObsoleteCustomerSessionError' && error.statusCode === 401
const checkoutPageSource = await readFile(new URL('../pages/checkout/purchase.vue', import.meta.url), 'utf8')
const checkoutScript = checkoutPageSource.split('<script setup lang="ts">')[1].split('</script>')[0]
const cartAwaitingSyncStart = checkoutScript.indexOf('const cartAwaitingSync = computed')
const cartAwaitingSyncEnd = checkoutScript.indexOf('\nconst promo', cartAwaitingSyncStart)
const canSubmitStart = checkoutScript.indexOf('const canSubmit = computed')
const canSubmitEnd = checkoutScript.indexOf('\nconst unavailableItems', canSubmitStart)
const checkoutReadinessSource = `${checkoutScript.slice(cartAwaitingSyncStart, cartAwaitingSyncEnd)}\n${checkoutScript.slice(canSubmitStart, canSubmitEnd)}`

const checkoutCanSubmit = (auth, cart) => {
  const context = vm.createContext({
    auth,
    cart,
    customerScope: { value: `customer:${auth.customer.id}` },
    sessionReady: { value: true },
    otherScopePending: { value: false },
    promo: { ready: { value: true } },
    form: { paymentMethod: 'cash', firstName: 'Fixture', lastName: 'Buyer', phoneNumber: '+380990000001' },
    onlinePaymentEnabled: { value: true },
    isDeliveryValid: { value: true },
    computed: fn => ({ get value() { return fn() } }),
  })
  vm.runInContext(`${checkoutReadinessSource}\nglobalThis.canSubmit = canSubmit.value`, context)
  return context.canSubmit
}

const setup = async (t, overrides = {}, storage = new Map()) => {
  const instance = pinia.createPinia()
  pinia.setActivePinia(instance)
  t.after(() => pinia.disposePinia(instance))
  const calls = [], toasts = []
  const broadcasts = []
  const states = new Map()
  const storeDefinitions = new Map()
  const nuxtApp = {}
  let auth, cart, favorites, ready
  const domain = {
    getProduct: async slug => product(Number(slug.split('-').at(-1))),
    getServerCart: async () => [],
    mergeServerCart: async items => { calls.push(['merge', auth.customer.id, items]) },
    getWishlist: async () => [],
    addServerCartItem: async (id, quantity) => { calls.push(['cart', auth.customer.id, id, quantity]); return { product: product(id), quantity } },
    addWishlistItem: async id => { calls.push(['favorite', auth.customer.id, id]); return { product: product(id), product_id: id } },
    deleteServerCartItem: async () => {}, deleteWishlistItem: async () => {},
    ...overrides.domain,
  }
  Object.defineProperty(globalThis, 'navigator', {
    value: overrides.navigator || { locks: { request: async (_name, _options, callback) => callback() } },
    configurable: true,
  })
  Object.assign(globalThis, {
    broadcastCustomerSessionChange: () => broadcasts.push(auth?.customer?.id ?? null),
    clearCustomerSessionAccessLease: () => {},
    clearPendingCustomerRefreshId: () => {},
    setCustomerSessionAccessLease: () => {},
    commerceHttpStatus: error => error.statusCode ?? error.response?.status,
    reportCommerceError: () => {},
    defineStore: (id, definition) => {
      storeDefinitions.set(id, definition)
      return pinia.defineStore(id, definition)
    },
    useNuxtApp: () => nuxtApp,
    useState: (key, init) => {
      if (!states.has(key)) states.set(key, { value: init() })
      return states.get(key)
    },
    useCustomerAuthStore: () => auth, useCartStore: () => cart, useFavoritesStore: () => favorites,
    useApi: () => overrides.api || (async path => {
      if (path === '/public/customers/me' && !auth.customer) throw { statusCode: 401 }
      return customer(auth.customer?.id ?? 1)
    }),
    useCatalogDomain: () => domain,
    useShopLocale: () => ({ terms: { value: { basket: { unavailable: 'unavailable', updateFailed: 'failed', quantityLimit: 'limit' } } } }),
    useToastStore: () => ({ show: (...args) => toasts.push(args) }),
    isProductUnavailable: item => item.is_available_for_purchase === false || item.is_effectively_visible === false,
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    defineNuxtPlugin: fn => fn,
  })
  Object.assign(globalThis, await importSource(await readFile(new URL('../../../packages/shared-utils/src/sessionTransitionGate.ts', import.meta.url), 'utf8')))
  const authModule = await importSource((await readFile(new URL('../stores/customerAuth.ts', import.meta.url), 'utf8'))
    .replace(/^import .*commerceTelemetry.*\n/m, '')
    .replace(/^import .*customerSessionSync.*\n/m, '')
    .replace(/^import .*sessionRefreshState.*\n/m, '')
    .replace(/^import .*shared-utils.*\n/m, ''))
  const cartModule = await importSource((await readFile(new URL('../stores/cart.ts', import.meta.url), 'utf8')).replace(/^import .*(product-visibility|commerceTelemetry).*\n/gm, ''))
  const favoritesModule = await importSource((await readFile(new URL('../stores/favorites.ts', import.meta.url), 'utf8')).replace(/^import .*product-visibility.*\n/m, ''))
  auth = authModule.useCustomerAuthStore(instance)
  cart = cartModule.useCartStore(instance)
  favorites = favoritesModule.useFavoritesStore(instance)
  return { auth, cart, favorites, domain, calls, toasts, broadcasts, storage, states, nuxtApp, authDefinition: storeDefinitions.get('customer-auth'), startPersistence: async () => {
    Object.assign(globalThis, await importSource(await readFile(new URL('../utils/product-presentation-refresh.ts', import.meta.url), 'utf8')))
    const plugin = await importSource((await readFile(new URL('../plugins/persist.client.ts', import.meta.url), 'utf8')).replace(/^import .*\n/gm, ''))
    plugin.default({ hook: (name, callback) => { assert.equal(name, 'app:mounted'); ready = callback } })
    ready()
    await new Promise(resolve => setImmediate(resolve))
  } }
}

test('session revalidation from another store wrapper waits for guest cart merge and server read', async t => {
  const mergeStarted = deferred(), releaseMerge = deferred()
  const events = []
  let state, revalidation
  state = await setup(t, {
    api: async path => {
      if (path === '/public/customers/auth/verify-session') return session(1)
      if (path === '/public/customers/me') { events.push('revalidation'); return customer(1) }
      throw new Error(`Unexpected API request: ${path}`)
    },
    domain: {
      mergeServerCart: async () => {
        const principalRevision = state.auth.principalTransitionRevision
        events.push('merge-start')
        mergeStarted.resolve()
        await releaseMerge.promise
        if (state.auth.principalTransitionRevision !== principalRevision) {
          events.push('merge-context-changed')
          throw Object.assign(new Error('principal context changed'), { name: 'SessionPrincipalContextChangedError' })
        }
        events.push('merge-204')
      },
      getServerCart: async () => { events.push('cart-read'); return [] },
    },
  })
  state.cart.setItems([{ product: product(11), quantity: 2 }])
  const wrap = () => new Proxy(state.auth, {
    get: (target, key) => Reflect.get(target, key, target),
    set: (target, key, value) => Reflect.set(target, key, value, target),
  })
  const loginStore = wrap(), revalidationStore = wrap()
  assert.notEqual(loginStore, revalidationStore)
  const login = state.authDefinition.actions.verifyOtp.call(loginStore, '+380990000001', '123456')
  await mergeStarted.promise
  revalidation = state.authDefinition.actions.revalidateSession.call(revalidationStore)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(events, ['merge-start'])

  releaseMerge.resolve()
  await login
  await revalidation
  assert.deepEqual(events, ['merge-start', 'merge-204', 'cart-read', 'revalidation'])
  assert.equal(state.auth.customer.id, 1)
})

test('guest snapshots survive a 401 and checkout waits for the session check', async t => {
  const checkSession = deferred()
  const checkStarted = deferred()
  const savedProduct = product(11)
  const storage = new Map([
    ['shop-cart', JSON.stringify({ ownerScope: 'guest', items: [{ product: savedProduct, quantity: 2 }] })],
    ['shop-favorites', JSON.stringify({ ownerScope: 'guest', items: [11], products: [savedProduct] })],
  ])
  const { auth, cart, favorites, states, startPersistence } = await setup(t, {
    api: () => { checkStarted.resolve(); return checkSession.promise },
  }, storage)
  const startup = startPersistence()
  await checkStarted.promise
  assert.equal(states.get('shop-persistence-ready').value, false)
  assert.equal(cart.count, 2)
  assert.deepEqual(favorites.items, [11])

  checkSession.reject({ statusCode: 401 })
  await startup
  assert.equal(states.get('shop-persistence-ready').value, true)
  assert.equal(auth.sessionStatus, 'anonymous')
  assert.equal(auth.sessionRevision, 0)
  assert.equal(cart.count, 2)
  assert.deepEqual(favorites.items, [11])
  assert.equal(JSON.parse(storage.get('shop-cart')).items[0].product.id, 11)
  assert.deepEqual(JSON.parse(storage.get('shop-favorites')).items, [11])
})

test('cross-tab account changes keep shopper A mounted and track the latest principal without accepting it', async t => {
  const first = deferred(), second = deferred(), third = deferred()
  let checks = 0
  const { auth, cart, favorites } = await setup(t, {
    api: path => {
      assert.equal(path, '/public/customers/me')
      return ++checks === 1 ? first.promise : checks === 2 ? second.promise : third.promise
    },
  })
  auth.setSession(session(1))
  const sessionRevision = auth.sessionRevision
  cart.ownerScope = favorites.ownerScope = 'customer:1'
  cart.setItems([{ product: product(11), quantity: 3 }])
  favorites.items = [11]

  const staleCheck = auth.revalidateFromAnotherTab()
  assert.equal(auth.isAuthenticated, true)
  assert.equal(auth.customer.id, 1)
  assert.equal(auth.pendingPrincipalChange.status, 'checking')
  assert.equal(auth.sessionRevision, sessionRevision)
  assert.equal(cart.count, 3)
  assert.deepEqual(favorites.items, [11])
  const latestCheck = auth.revalidateFromAnotherTab()
  assert.equal(checks, 2)

  first.resolve(customer(1))
  await assert.rejects(staleCheck, obsolete)
  second.resolve(customer(2))
  await latestCheck

  assert.equal(auth.customer.id, 1)
  assert.equal(auth.pendingPrincipalChange.status, 'changed')
  assert.equal(auth.pendingPrincipalChange.principalId, 2)
  assert.equal(auth.sessionRevision, sessionRevision)
  assert.equal(cart.ownerScope, 'customer:1')
  assert.equal(cart.count, 3)
  assert.deepEqual(favorites.items, [11])

  const newestCheck = auth.revalidateFromAnotherTab()
  assert.equal(checks, 3)
  third.resolve(customer(3))
  await newestCheck
  assert.equal(auth.customer.id, 1)
  assert.equal(auth.pendingPrincipalChange.principalId, 3)
  assert.equal(cart.ownerScope, 'customer:1')
  assert.equal(cart.count, 3)
})

test('an expired cross-tab session keeps the old page blocked until the user accepts the guest session', async t => {
  const { auth, cart } = await setup(t, {
    api: async path => {
      assert.equal(path, '/public/customers/me')
      throw { statusCode: 401 }
    },
  })
  auth.setSession(session(1))
  cart.ownerScope = 'customer:1'
  cart.setItems([{ product: product(11), quantity: 3 }])

  const sessionRevision = auth.sessionRevision
  await assert.rejects(auth.revalidateFromAnotherTab(), error => error.statusCode === 401)
  assert.equal(auth.isAuthenticated, true)
  assert.equal(auth.customer.id, 1)
  assert.equal(auth.pendingPrincipalChange.status, 'changed')
  assert.equal(auth.pendingPrincipalChange.principalId, null)
  assert.equal(auth.sessionRevision, sessionRevision)
  assert.equal(cart.count, 3)
  assert.equal(await auth.acceptPendingPrincipalChange(), 'changed')
  assert.equal(auth.customer.id, 1)
  assert.equal(auth.pendingPrincipalChange.principalId, null)
  assert.equal(cart.count, 3)
  assert.equal(cart.ownerScope, 'customer:1')
})

test('a guest cart survives cross-tab guest→B confirmation and max-merges after reload, retrying an unavailable merge', async t => {
  const savedProduct = product(11)
  const storage = new Map([
    ['shop-cart', JSON.stringify({ ownerScope: 'guest', items: [{ product: savedProduct, quantity: 3 }] })],
  ])
  let accountBAvailable = false
  const { auth, cart, startPersistence } = await setup(t, {
    api: async path => {
      assert.equal(path, '/public/customers/me')
      if (!accountBAvailable) throw { statusCode: 401 }
      return customer(2)
    },
  }, storage)

  await startPersistence()
  assert.equal(auth.sessionStatus, 'anonymous')
  assert.equal(cart.ownerScope, 'guest')
  assert.equal(cart.count, 3)

  accountBAvailable = true
  await auth.revalidateFromAnotherTab()
  assert.equal(auth.customer, null)
  assert.equal(auth.pendingPrincipalChange.status, 'changed')
  assert.equal(auth.pendingPrincipalChange.principalId, 2)
  assert.equal(cart.ownerScope, 'guest')
  assert.equal(cart.count, 3)
  assert.equal(await auth.acceptPendingPrincipalChange(), 'changed')
  assert.equal(auth.customer, null)
  assert.equal(JSON.parse(storage.get('shop-cart')).ownerScope, 'guest')

  let mergeAvailable = false
  let mergeAttempts = 0
  let serverQuantity = 5
  const submitted = []
  const reloaded = await setup(t, {
    api: async path => {
      if (path === '/public/customers/me') return customer(2)
      throw new Error(`Unexpected API request: ${path}`)
    },
    domain: {
      mergeServerCart: async items => {
        submitted.push(items)
        mergeAttempts++
        if (!mergeAvailable) throw { statusCode: 503 }
        for (const item of items) {
          if (item.product_id === 11) serverQuantity = Math.max(serverQuantity, item.quantity)
        }
      },
      getServerCart: async () => [{ product: product(11), quantity: serverQuantity }],
    },
  }, storage)
  await reloaded.startPersistence()

  assert.equal(reloaded.auth.customer.id, 2)
  assert.equal(reloaded.cart.ownerScope, 'guest')
  assert.equal(reloaded.cart.count, 3)
  assert.equal(reloaded.cart.serverSyncRequired, true)
  assert.match(reloaded.cart.error, /merge/i)
  assert.equal(mergeAttempts, 1)

  mergeAvailable = true
  await reloaded.cart.syncFromServer()

  assert.deepEqual(submitted, [
    [{ product_id: 11, quantity: 3 }],
    [{ product_id: 11, quantity: 3 }],
  ])
  assert.equal(mergeAttempts, 2)
  assert.equal(reloaded.cart.ownerScope, 'customer:2')
  assert.equal(reloaded.cart.serverSyncRequired, false)
  assert.equal(reloaded.cart.count, 5)
  await reloaded.cart.syncFromServer()
  assert.equal(mergeAttempts, 2)
  assert.equal(reloaded.cart.count, 5)
})

test('cabinet route guard rechecks an existing customer before allowing protected content', async t => {
  const { auth } = await setup(t)
  auth.setSession(session(1))
  let revalidations = 0
  auth.revalidateSession = async () => {
    revalidations++
    auth.beginSessionRevalidation()
    auth.sessionStatus = 'anonymous'
  }
  const opened = []
  const source = (await readFile(new URL('../middleware/cabinet-auth.global.ts', import.meta.url), 'utf8'))
    .replace('import.meta.server', 'false')
    .replace('export default ', 'return ')
  const run = new Function('defineNuxtRouteMiddleware', 'useNuxtApp', 'useCustomerAuthStore', 'useModalStore', 'navigateTo', 'abortNavigation', source)(
    callback => callback,
    () => ({ isHydrating: false }),
    () => auth,
    () => ({ openModal: (...args) => opened.push(args) }),
    path => path,
    () => 'aborted',
  )

  assert.equal(await run({ path: '/shop/cabinet/orders', fullPath: '/shop/cabinet/orders' }), 'aborted')
  assert.equal(revalidations, 1)
  assert.equal(auth.isAuthenticated, true)
  assert.equal(auth.pendingPrincipalChange.status, 'checking')
  assert.deepEqual(opened, [])
  assert.equal(await run({ path: '/products', fullPath: '/products' }), 'aborted')
  assert.equal(revalidations, 1)
})

for (const transition of ['logout', 'switch']) {
  test(`${transition} clears account favorites and only logout keeps the current browser cart`, async t => {
    const { auth, cart, favorites } = await setup(t)
    auth.setSession(session(1))
    cart.ownerScope = favorites.ownerScope = 'customer:1'
    cart.setItems([{ product: product(11), quantity: 2 }])
    favorites.items = [11]; favorites.products = [product(11)]
    if (transition === 'logout') auth.clearSession()
    else auth.setSession(session(2))
    assert.equal(cart.count, transition === 'logout' ? 2 : 0)
    assert.equal(favorites.count, 0)
    assert.equal(favorites.products.length, 0)
    assert.equal(cart.ownerScope, transition === 'logout' ? 'guest' : 'customer:2')
  })
}

test('successful login merges genuine guest cart once, then uses the authoritative account cart', async t => {
  const { auth, cart, favorites, calls } = await setup(t, { api: async () => session(2), domain: {
    getServerCart: async () => [{ product: product(11), quantity: 2 }],
  } })
  cart.setItems([{ product: product(11), quantity: 2 }])
  await auth.verifyOtp('+380990000001', '123456')
  assert.deepEqual(calls, [['merge', 2, [{ product_id: 11, quantity: 2 }]]])
  assert.equal(cart.ownerScope, 'customer:2')
  assert.equal(favorites.ownerScope, 'customer:2')
  await cart.syncFromServer()
  assert.equal(calls.length, 1)
})

test('a rejected cart merge preserves guest rows for a successful retry', async t => {
  let mergeAttempts = 0
  let serverReads = 0
  const submitted = []
  const serverItems = [{ product: product(11), quantity: 4 }, { product: product(12), quantity: 1 }]
  const { auth, cart } = await setup(t, { api: async () => session(1), domain: {
    mergeServerCart: async items => {
      submitted.push(items)
      mergeAttempts++
      if (mergeAttempts === 1) throw { statusCode: 409 }
    },
    getServerCart: async () => { serverReads++; return serverItems },
  } })
  cart.setItems([{ product: product(11), quantity: 2 }, { product: product(12), quantity: 1 }])

  await auth.verifyOtp('+380990000001', '123456')

  assert.equal(cart.ownerScope, 'guest')
  assert.deepEqual(cart.items.map(({ product: item, quantity }) => [item.id, quantity]), [[11, 2], [12, 1]])
  assert.equal(serverReads, 0)

  await cart.syncFromServer()

  assert.deepEqual(submitted, [
    [{ product_id: 11, quantity: 2 }, { product_id: 12, quantity: 1 }],
    [{ product_id: 11, quantity: 2 }, { product_id: 12, quantity: 1 }],
  ])
  assert.equal(serverReads, 1)
  assert.equal(cart.ownerScope, 'customer:1')
  assert.deepEqual(cart.items.map(({ product: item, quantity }) => [item.id, quantity]), [[11, 4], [12, 1]])
})

test('checkout stays blocked after an accepted merge until the server cart read succeeds', async t => {
  let serverReads = 0
  const mergeCalls = []
  const { auth, cart } = await setup(t, { api: async () => session(1), domain: {
    mergeServerCart: async items => { mergeCalls.push(items) },
    getServerCart: async () => {
      serverReads++
      if (serverReads === 1) throw { statusCode: 503 }
      return [{ product: product(11), quantity: 5 }]
    },
  } })
  cart.setItems([{ product: product(11), quantity: 2 }])

  await auth.verifyOtp('+380990000001', '123456')

  assert.equal(cart.ownerScope, 'customer:1')
  assert.equal(cart.syncing, false)
  assert.equal(cart.serverSyncRequired, true)
  assert.match(cart.error, /server cart/i)
  assert.equal(checkoutCanSubmit(auth, cart), false)

  await cart.syncFromServer()

  assert.equal(mergeCalls.length, 1)
  assert.equal(serverReads, 2)
  assert.equal(cart.serverSyncRequired, false)
  assert.equal(cart.error, '')
  assert.deepEqual(cart.items.map(({ product: item, quantity }) => [item.id, quantity]), [[11, 5]])
  assert.equal(checkoutCanSubmit(auth, cart), true)

  cart.serverSyncRequired = false
  cart.error = 'Could not update server cart.'
  assert.equal(checkoutCanSubmit(auth, cart), false)
  assert.match(checkoutPageSource, /v-if="auth\.isAuthenticated && cart\.error"/)
  assert.match(checkoutPageSource, /@click="cart\.syncFromServer\(\)\.catch\(\(\) => \{\}\)"/)
  await cart.syncFromServer()
  assert.equal(cart.error, '')
  assert.equal(checkoutCanSubmit(auth, cart), true)
})

test('a reload after accepted cart rows waits for startup sync before enabling checkout', async t => {
  let serverReads = 0
  const storage = new Map([
    ['shop-cart', JSON.stringify({ ownerScope: 'customer:1', items: [{ product: product(11), quantity: 2 }] })],
  ])
  const { auth, cart, states, startPersistence } = await setup(t, {
    api: async path => path === '/public/customers/me' ? customer(1) : customer(1),
    domain: {
      getServerCart: async () => {
        serverReads++
        if (serverReads === 1) throw { statusCode: 503 }
        return [{ product: product(11), quantity: 5 }]
      },
    },
  }, storage)

  await startPersistence()

  assert.equal(auth.isAuthenticated, true)
  assert.equal(states.get('shop-persistence-ready').value, true)
  assert.equal(cart.serverSyncRequired, true)
  assert.match(cart.error, /server cart/i)
  assert.equal(checkoutCanSubmit(auth, cart), false)

  await cart.syncFromServer()

  assert.equal(cart.serverSyncRequired, false)
  assert.equal(cart.error, '')
  assert.deepEqual(cart.items.map(({ product: item, quantity }) => [item.id, quantity]), [[11, 5]])
  assert.equal(checkoutCanSubmit(auth, cart), true)
})

test('an expired cookie keeps the browser cart and merges it when the same shopper returns', async t => {
  const storage = new Map([
    ['shop-cart', JSON.stringify({ ownerScope: 'customer:1', items: [{ product: product(11), quantity: 3 }, { product: product(12), quantity: 2 }] })],
  ])
  const { auth, cart, calls, startPersistence } = await setup(t, {
    api: async path => {
      if (path.endsWith('/me')) throw { statusCode: 401 }
      return session(1)
    },
    domain: { getServerCart: async () => [{ product: product(11), quantity: 6 }, { product: product(12), quantity: 2 }] },
  }, storage)
  await startPersistence()
  assert.equal(auth.isAuthenticated, false)
  assert.equal(cart.count, 5)
  await cart.add(product(11), 1)
  await auth.verifyOtp('+380990000001', '123456')
  assert.deepEqual(calls, [['merge', 1, [{ product_id: 11, quantity: 4 }, { product_id: 12, quantity: 2 }]]])
  assert.equal(cart.count, 8)
})

test('offline reload then confirmed anonymous session restores carryover when the same shopper logs in', async t => {
  const storage = new Map([
    ['shop-cart', JSON.stringify({
      ownerScope: 'guest',
      items: [{ product: product(11), quantity: 3, carriedFrom: { scope: 'customer:1', guestQuantity: 0, pendingMerge: false } }],
    })],
  ])
  const offline = await setup(t, {
    api: async path => {
      assert.equal(path, '/public/customers/me')
      throw new Error('offline')
    },
  }, storage)

  await offline.startPersistence()
  assert.equal(offline.auth.sessionStatus, 'offline')
  assert.equal(offline.cart.ownerScope, 'guest')
  const firstReloadSnapshot = JSON.parse(storage.get('shop-cart'))
  assert.equal(firstReloadSnapshot.ownerScope, 'guest')
  assert.equal(firstReloadSnapshot.items[0].carriedFrom.scope, 'customer:1')
  assert.equal(firstReloadSnapshot.items[0].carriedFrom.pendingMerge, false)

  let serverQuantity = 5
  const submitted = []
  const confirmedAnonymous = await setup(t, {
    api: async path => {
      if (path === '/public/customers/me') throw { statusCode: 401 }
      if (path === '/public/customers/auth/verify-session') return session(1)
      throw new Error(`Unexpected API request: ${path}`)
    },
    domain: {
      mergeServerCart: async items => {
        submitted.push(items)
        for (const item of items) {
          if (item.product_id === 11) serverQuantity = Math.max(serverQuantity, item.quantity)
        }
      },
      getServerCart: async () => [{ product: product(11), quantity: serverQuantity }],
    },
  }, storage)
  await confirmedAnonymous.startPersistence()

  assert.equal(confirmedAnonymous.auth.sessionStatus, 'anonymous')
  assert.equal(confirmedAnonymous.cart.items[0].carriedFrom.scope, 'customer:1')
  assert.equal(confirmedAnonymous.cart.items[0].carriedFrom.pendingMerge, true)
  await confirmedAnonymous.auth.verifyOtp('+380990000001', '123456')

  assert.deepEqual(submitted, [[{ product_id: 11, quantity: 3 }]])
  assert.equal(confirmedAnonymous.cart.ownerScope, 'customer:1')
  assert.equal(confirmedAnonymous.cart.count, 5)
})

test('valid A bootstrap replaces a carried snapshot with A server cart without merging it', async t => {
  const storage = new Map([
    ['shop-cart', JSON.stringify({
      ownerScope: 'guest',
      items: [{ product: product(11), quantity: 3, carriedFrom: { scope: 'customer:1', guestQuantity: 0, pendingMerge: false } }],
    })],
  ])
  const merges = []
  const { auth, cart, startPersistence } = await setup(t, {
    api: async path => {
      assert.equal(path, '/public/customers/me')
      return customer(1)
    },
    domain: {
      mergeServerCart: async items => merges.push(items),
      getServerCart: async () => [{ product: product(11), quantity: 5 }],
    },
  }, storage)

  await startPersistence()

  assert.equal(auth.customer.id, 1)
  assert.deepEqual(merges, [])
  assert.equal(cart.ownerScope, 'customer:1')
  assert.equal(cart.count, 5)
})

test('B login never receives persisted A carryover after anonymous confirmation', async t => {
  const storage = new Map([
    ['shop-cart', JSON.stringify({
      ownerScope: 'guest',
      items: [{ product: product(11), quantity: 3, carriedFrom: { scope: 'customer:1', guestQuantity: 0, pendingMerge: false } }],
    })],
  ])
  const merges = []
  const { auth, cart, startPersistence } = await setup(t, {
    api: async path => {
      if (path === '/public/customers/me') throw { statusCode: 401 }
      if (path === '/public/customers/auth/verify-session') return session(2)
      throw new Error(`Unexpected API request: ${path}`)
    },
    domain: {
      mergeServerCart: async items => merges.push(items),
      getServerCart: async () => [{ product: product(12), quantity: 1 }],
    },
  }, storage)

  await startPersistence()
  assert.equal(cart.items[0].carriedFrom.pendingMerge, true)
  await auth.verifyOtp('+380990000001', '123456')

  assert.deepEqual(merges, [])
  assert.equal(cart.ownerScope, 'customer:2')
  assert.deepEqual(cart.items.map(({ product: item, quantity }) => [item.id, quantity]), [[12, 1]])
})

test('a valid cookie reload reads the current account cart without restoring older cached quantities', async t => {
  const storage = new Map([
    ['shop-cart', JSON.stringify({ ownerScope: 'customer:1', items: [{ product: product(11), quantity: 5 }] })],
  ])
  const { cart, calls, startPersistence } = await setup(t, {
    api: async () => customer(1),
    domain: { getServerCart: async () => [{ product: product(11), quantity: 2 }] },
  }, storage)
  await startPersistence()
  assert.deepEqual(calls, [])
  assert.equal(cart.count, 2)
})

test('switching to a different shopper merges only their guest selections', async t => {
  const { auth, cart, calls } = await setup(t, { api: async () => session(2) })
  auth.setSession(session(1))
  cart.ownerScope = 'customer:1'
  cart.setItems([{ product: product(11), quantity: 3 }, { product: product(12), quantity: 2 }])
  await auth.logout()
  await cart.update(11, 5)
  await cart.update(11, 4)
  await cart.add(product(13), 2)
  await auth.verifyOtp('+380990000001', '123456')
  assert.deepEqual(calls, [['merge', 2, [{ product_id: 11, quantity: 1 }, { product_id: 13, quantity: 2 }]]])
})

test('a live 401 retains cart contents and pending writes retry only for the same shopper', async t => {
  let fail = true
  const retries = []
  const { auth, cart } = await setup(t, { api: async () => session(1), domain: {
    mergeServerCart: async items => { retries.push(items); if (fail) throw { statusCode: 401 } },
    getServerCart: async () => [{ product: product(11), quantity: 4 }],
  } })
  cart.setItems([{ product: product(11), quantity: 4 }])
  await assert.rejects(auth.verifyOtp('+380990000001', '123456'), obsolete)
  assert.equal(auth.isAuthenticated, false)
  assert.equal(cart.count, 4)
  fail = false
  await auth.verifyOtp('+380990000001', '123456')
  assert.deepEqual(retries, [[{ product_id: 11, quantity: 4 }], [{ product_id: 11, quantity: 4 }]])
  assert.equal(cart.count, 4)
})

test('customer login notifies other tabs as soon as the cookie-backed identity is established', async t => {
  const pendingMerge = deferred(), mergeStarted = deferred()
  const { auth, cart, broadcasts } = await setup(t, {
    api: async () => session(2),
    domain: {
      addServerCartItem: async (id, quantity) => {
        mergeStarted.resolve()
        await pendingMerge.promise
        return { product: product(id), quantity }
      },
      mergeServerCart: async () => {
        mergeStarted.resolve()
        await pendingMerge.promise
      },
    },
  })
  cart.setItems([{ product: product(11), quantity: 2 }])

  const login = auth.verifyOtp('+380990000001', '123456')
  await mergeStarted.promise
  assert.deepEqual(broadcasts, [2])
  pendingMerge.resolve()
  await login
})

for (const storeName of ['cart', 'favorites']) {
  for (const outcome of ['success', 'failure']) {
    test(`late ${storeName} sync ${outcome} cannot repopulate or alter a new account`, async t => {
      const pending = deferred()
      const apiName = storeName === 'cart' ? 'getServerCart' : 'getWishlist'
      const state = await setup(t, { domain: { [apiName]: () => pending.promise } })
      state.auth.setSession(session(1))
      const operation = state[storeName].syncFromServer()
      state.auth.clearSession(); state.auth.setSession(session(2))
      if (outcome === 'success') pending.resolve([{ product: product(11), product_id: 11, quantity: 2 }])
      else pending.reject(new Error('old account offline'))
      await operation
      assert.equal(state[storeName].items.length, 0)
      assert.equal(state[storeName].error, '')
      assert.equal(state.auth.customer.id, 2)
    })
  }
}

for (const action of ['fetchMe', 'updateProfile', 'verifyOtp']) {
  for (const outcome of ['success', 'failure']) {
    test(`late ${action} ${outcome} cannot replace or log out a newer session`, async t => {
      const pending = deferred(), started = deferred()
      const { auth, calls } = await setup(t, { api: () => { started.resolve(); return pending.promise } })
      auth.setSession(session(1))
      const operation = action === 'fetchMe' ? auth.fetchMe() : action === 'updateProfile' ? auth.updateProfile({ name: 'Changed' }) : auth.verifyOtp('+380990000001', '123456')
      await started.promise
      auth.clearSession(); auth.setSession(session(2))
      const rejected = assert.rejects(operation, outcome === 'success' || action !== 'verifyOtp' ? obsolete : /old account offline/)
      if (outcome === 'success') pending.resolve(action === 'verifyOtp' ? session(1) : customer(1))
      else pending.reject(new Error('old account offline'))
      await rejected
      assert.equal(auth.customer.id, 2)
      assert.equal(auth.error, '')
      assert.equal(calls.length, 0)
    })
  }
}

test('an obsolete availability check cannot add its item into the next account', async t => {
  const pending = deferred()
  const { auth, cart, calls, toasts } = await setup(t, { domain: { getProduct: () => pending.promise } })
  const operation = cart.add(product(11))
  auth.setSession(session(2))
  pending.resolve(product(11)); await operation
  assert.deepEqual(calls, [])
  assert.deepEqual(toasts, [])
  assert.equal(cart.count, 0)
})

for (const storeName of ['cart', 'favorites']) {
  test(`late ${storeName} add cannot insert old account data or show a success toast`, async t => {
    const pending = deferred()
    const apiName = storeName === 'cart' ? 'addServerCartItem' : 'addWishlistItem'
    const state = await setup(t, { domain: { [apiName]: () => pending.promise } })
    state.auth.setSession(session(1))
    if (storeName === 'cart') state.cart.ownerScope = 'customer:1'
    const operation = storeName === 'cart' ? state.cart.add(product(11)) : state.favorites.add(11, product(11))
    // Cart add first awaits its availability recheck.
    await new Promise(resolve => setImmediate(resolve))
    state.auth.clearSession(); state.auth.setSession(session(2))
    pending.resolve({ product: product(11), product_id: 11, quantity: 1 }); await operation
    assert.equal(state[storeName].items.length, 0)
    assert.deepEqual(state.toasts, [])
  })

  test(`${storeName} guest merge cannot transfer already submitted items to another shopper`, async t => {
    const pending = deferred(), writes = []
    const apiName = storeName === 'cart' ? 'mergeServerCart' : 'addWishlistItem'
    const state = await setup(t, { domain: { [apiName]: id => { writes.push(id); return pending.promise } } })
    state.cart.setItems([{ product: product(11), quantity: 2 }, { product: product(12), quantity: 1 }])
    state.favorites.items = [11, 12]
    state.auth.setSession(session(1))
    const operation = storeName === 'cart' ? state.cart.syncFromServer() : state.favorites.mergeAnonymousIntoServer()
    state.auth.setSession(session(2))
    pending.resolve({ product: product(11), quantity: 2 }); await operation
    assert.deepEqual(writes, storeName === 'cart' ? [[{ product_id: 11, quantity: 2 }, { product_id: 12, quantity: 1 }]] : [11])
    assert.equal(state[storeName].items.length, 0)
  })
}

test('a delayed cart decrease cannot re-add an account A product into account B', async t => {
  const pending = deferred()
  const { auth, cart, calls } = await setup(t, { domain: { deleteServerCartItem: () => pending.promise } })
  auth.setSession(session(1))
  cart.ownerScope = 'customer:1'
  cart.setItems([{ product: product(11), quantity: 2 }])
  const operation = cart.update(11, 1)
  auth.setSession(session(2))
  pending.resolve(); await operation
  assert.deepEqual(calls, [])
  assert.equal(cart.count, 0)
})

test('obsolete completion cannot unlock a new account cart request', async t => {
  const oldRequest = deferred(), newRequest = deferred()
  let requests = 0
  const { auth, cart } = await setup(t, { domain: { getServerCart: () => (++requests === 1 ? oldRequest : newRequest).promise } })
  auth.setSession(session(1))
  const oldOperation = cart.syncFromServer()
  auth.setSession(session(2))
  const newOperation = cart.syncFromServer()
  oldRequest.resolve([]); await oldOperation
  assert.equal(cart.syncing, true)
  newRequest.resolve([]); await newOperation
  assert.equal(cart.syncing, false)
})

for (const legacy of [false, true]) {
  for (const transition of ['logout', 'switch']) {
    test(`${legacy ? 'unscoped legacy' : 'owned'} snapshot follows guest visibility rules after early ${transition} and reload`, async t => {
      const owner = legacy ? {} : { ownerScope: 'customer:1' }
      const storage = new Map([
        ['shop-customer-auth', JSON.stringify({ accessToken: 'legacy-secret', customer: customer(1) })],
        ['shop-cart', JSON.stringify({ ...owner, items: [{ product: product(11), quantity: 2 }] })],
        ['shop-favorites', JSON.stringify({ ...owner, items: [11], products: [product(11)] })],
      ])
      const first = await setup(t, {}, storage)
      first.auth.setSession(session(1))
      first.cart.ownerScope = 'customer:1'
      first.favorites.ownerScope = 'customer:1'
      if (transition === 'logout') first.auth.clearSession()
      else first.auth.setSession(session(2))
      await first.startPersistence()
      assert.equal(storage.has('shop-customer-auth'), false)
      const expectedQuantity = !legacy && transition === 'logout' ? 2 : 0
      assert.equal(first.cart.count, expectedQuantity)
      assert.equal(first.favorites.count, 0)
      assert.equal(JSON.parse(storage.get('shop-cart')).items.length, expectedQuantity ? 1 : 0)
      const second = await setup(t, transition === 'switch' ? {
        api: async path => {
          if (path === '/public/customers/me') return customer(2)
          throw { statusCode: 401 }
        },
      } : {}, storage)
      await second.startPersistence()
      assert.equal(second.cart.count, expectedQuantity)
      assert.equal(second.favorites.count, 0)
      assert.equal(second.cart.ownerScope, transition === 'logout' ? 'guest' : 'customer:2')
    })
  }
}


test('direct replacement session resets obsolete OTP loading state', async t => {
  const pending = deferred()
  const { auth } = await setup(t, { api: () => pending.promise })
  const operation = auth.verifyOtp('+380990000001', '123456')
  assert.equal(auth.loading, true)
  auth.setSession(session(2))
  assert.equal(auth.loading, false)
  const rejected = assert.rejects(operation, obsolete)
  pending.resolve(session(1)); await rejected
  assert.equal(auth.loading, false)
  assert.equal(auth.customer.id, 2)
})

test('OTP verification cannot report successful old-account login after its merge was interrupted', async t => {
  const pending = deferred()
  const { auth, cart } = await setup(t, { api: async () => session(1), domain: { mergeServerCart: () => pending.promise } })
  cart.setItems([{ product: product(11), quantity: 2 }])
  const operation = auth.verifyOtp('+380990000001', '123456')
  await new Promise(resolve => setImmediate(resolve))
  auth.setSession(session(2))
  const rejected = assert.rejects(operation, obsolete)
  pending.resolve({ product: product(11), quantity: 2 }); await rejected
  assert.equal(auth.customer.id, 2)
  assert.equal(auth.loading, false)
  assert.equal(cart.count, 0)
})
