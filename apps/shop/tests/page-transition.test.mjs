import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript-test-api')
const source = await readFile(new URL('../plugins/page-transition.client.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source.replace('export default ', 'globalThis.plugin = '), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText.replace(/export \{\};?/, '')

function setup() {
  let time = 0, id = 0
  const timers = new Map(), hooks = {}, visible = { value: false }
  const components = new Map()
  const route = fullPath => {
    const path = fullPath.split(/[?#]/)[0]
    if (!components.has(path)) components.set(path, {})
    return { fullPath, path, matched: [{ components: { default: components.get(path) } }] }
  }
  const router = {
    currentRoute: { value: route('/') },
    beforeEach: fn => { router.before = fn }, afterEach: fn => { router.after = fn }, onError: fn => { router.error = fn },
  }
  const context = vm.createContext({ defineNuxtPlugin: fn => fn, useRouter: () => router, usePageTransitionOverlay: () => visible,
    window: { setTimeout: (fn, delay) => { timers.set(++id, { fn, at: time + delay }); return id }, clearTimeout: key => timers.delete(key) } })
  vm.runInContext(compiled, context)
  context.plugin({ hook: (name, fn) => { hooks[name] = fn } })
  const tick = async duration => {
    const end = time + duration
    while (true) {
      const next = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
      if (!next) break
      time = next[1].at; timers.delete(next[0]); next[1].fn(); await Promise.resolve()
    }
    time = end
  }
  const navigate = async path => {
    const to = route(path), from = router.currentRoute.value
    assert.equal(router.before(to, from), undefined, 'the route guard must not block navigation')
    router.currentRoute.value = to; router.after(to, from)
    return to
  }
  const page = () => ({ type: router.currentRoute.value.matched.at(-1).components.default })
  return { router, hooks, visible, tick, navigate, route, page }
}

test('opening order history from the storefront never covers the list', async () => {
  const app = setup()
  await app.navigate('/shop/cabinet/purchase-history?page=2')
  await app.tick(500)
  assert.equal(app.visible.value, false)
})

test('skips the overlay when the destination finishes before the show delay', async () => {
  const app = setup()
  await app.navigate('/shop/checkout/purchase')
  await app.tick(149); assert.equal(app.visible.value, false)
  app.hooks['page:finish'](app.page())
  await app.tick(1000); assert.equal(app.visible.value, false)
})

test('waits for the destination page and ignores duplicate navigation loading end', async () => {
  const app = setup()
  const to = await app.navigate('/shop/checkout/purchase')
  const page = app.page(); app.hooks['page:start'](page)
  await app.tick(150); assert.equal(app.visible.value, true)
  app.router.after(app.route('/shop/checkout/purchase'), to, { type: 16 })
  await app.tick(1000); assert.equal(app.visible.value, true)
  app.hooks['page:finish'](page)
  assert.equal(app.visible.value, false)
})

test('stale asynchronous completion cannot reveal a newer page, including a synchronous replacement', async () => {
  const app = setup()
  await app.navigate('/shop/payment/1'); const first = app.page(); app.hooks['page:start'](first)
  await app.navigate('/shop/payment/2'); const second = app.page()
  app.hooks['page:finish'](first); await app.tick(1000)
  assert.equal(app.visible.value, true)
  app.hooks['page:finish'](second)
  assert.equal(app.visible.value, false)
})

test('query and hash changes skip overlay while preserving an already loading page', async () => {
  const app = setup()
  await app.navigate('/shop/checkout/purchase'); const page = app.page(); app.hooks['page:start'](page)
  await app.tick(150)
  await app.navigate('/shop/checkout/purchase?sort=1#b'); assert.equal(app.visible.value, true)
  app.hooks['page:finish'](page); assert.equal(app.visible.value, false)
  await app.navigate('/shop/checkout/purchase?sort=2'); assert.equal(app.visible.value, false)
})

test('cabinet internal navigation skips the overlay', async () => {
  const app = setup(); app.router.currentRoute.value = app.route('/shop/cabinet')
  await app.navigate('/shop/cabinet/favorites'); assert.equal(app.visible.value, false)
})

test('cancelled navigation only releases its own overlay and errors recover', async () => {
  const app = setup()
  const first = await app.navigate('/shop/payment/1')
  const second = await app.navigate('/shop/payment/2')
  app.router.after(first, {}, { type: 8 }); await app.tick(150); assert.equal(app.visible.value, true)
  app.router.error(new Error('failure'), second); assert.equal(app.visible.value, false)
  await app.navigate('/shop/checkout/recover'); app.hooks['app:error'](new Error('failure')); await app.tick(150); assert.equal(app.visible.value, false)
})

test('an old visit to the same path cannot finish a later visit', async () => {
  const app = setup()
  await app.navigate('/shop/payment/1'); const old = app.page(); app.hooks['page:start'](old)
  await app.navigate('/shop/payment/2')
  await app.navigate('/shop/payment/1'); const current = app.page(); app.hooks['page:start'](current)
  app.hooks['page:finish'](old); await app.tick(1000); assert.equal(app.visible.value, true)
  app.hooks['page:finish'](current); assert.equal(app.visible.value, false)
})

test('a rejected or cancelled query cannot release the still-loading page', async () => {
  for (const failure of [4, 8]) {
    const app = setup()
    const original = await app.navigate('/shop/checkout/purchase')
    const page = app.page(); app.hooks['page:start'](page)
    const query = app.route('/shop/checkout/purchase?probe=1')
    await app.router.before(query, original)
    app.router.after(query, original, { type: failure })
    app.router.after(app.route('/shop/checkout/purchase'), original, { type: 16 })
    app.router.error(new Error('query failed'), query)
    await app.tick(1000); assert.equal(app.visible.value, true)
    app.hooks['page:finish'](page)
    assert.equal(app.visible.value, false)
  }
})

test('query navigation after page finish cannot reopen the overlay', async () => {
  for (const failure of [undefined, { type: 4 }]) {
    const app = setup()
    const original = await app.navigate('/shop/checkout/purchase')
    const page = app.page(); app.hooks['page:start'](page); app.hooks['page:finish'](page)
    const query = app.route('/shop/checkout/purchase?probe=1')
    await app.router.before(query, original)
    if (!failure) app.router.currentRoute.value = query
    app.router.after(query, original, failure)
    await app.tick(150)
    assert.equal(app.visible.value, false, failure ? 'failed query' : 'successful query')
  }
})

test('storefront links stay uncovered even on slow requests', async () => {
  const app = setup()
  for (const path of ['/shop', '/shop/products/15ml', '/shop/products/30ml', '/shop/catalog', '/shop/top',
    '/shop/sale', '/shop/brands', '/shop/contacts', '/shop/delivery-payment', '/shop/favorites', '/shop/payment-info']) {
    await app.navigate(path)
    await app.tick(1000)
    assert.equal(app.visible.value, false, path)
  }
  await app.navigate('/shop/cabinet')
  await app.tick(150)
  assert.equal(app.visible.value, true)
  await app.navigate('/shop/catalog')
  assert.equal(app.visible.value, false)
})
