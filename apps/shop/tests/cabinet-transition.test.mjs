import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'
import ts from 'typescript-test-api'

const source = await readFile(new URL('../plugins/page-transition.client.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source.replace('export default ', 'globalThis.plugin = '), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText.replace(/export \{\};?/, '')

function setup() {
  const visible = { value: false }
  const timers = new Map()
  const hooks = {}
  let id = 0
  const router = {
    currentRoute: { value: { fullPath: '/shop/', path: '/shop/' } },
    beforeEach: fn => { router.before = fn },
    afterEach: fn => { router.after = fn },
    onError: fn => { router.error = fn },
  }
  const context = vm.createContext({
    defineNuxtPlugin: fn => fn,
    useRouter: () => router,
    usePageTransitionOverlay: () => visible,
    window: {
      setTimeout: (fn, delay) => { timers.set(++id, { fn, delay }); return id },
      clearTimeout: key => timers.delete(key),
    },
  })
  vm.runInContext(compiled, context)
  context.plugin({ hook: (name, fn) => { hooks[name] = fn } })
  const flush = async delay => {
    for (const [key, timer] of [...timers]) {
      if (timer.delay !== delay) continue
      timers.delete(key)
      timer.fn()
      await Promise.resolve()
    }
  }
  const component = {}
  const route = fullPath => ({ fullPath, path: fullPath.split(/[?#]/)[0], matched: [{ components: { default: component } }] })
  let target
  const begin = (from, to) => {
    router.currentRoute.value = route(from)
    target = route(to)
    return router.before(target, route(from))
  }
  const commit = (to, failure) => {
    if (!failure) router.currentRoute.value = target
    router.after(target, {}, failure)
  }
  return { visible, timers, router, hooks, flush, begin, commit, page: () => ({ type: component }), target: () => target }
}

test('all seven cabinet child routes skip the global overlay and delay', async () => {
  const paths = ['/shop/cabinet', '/shop/cabinet/settings', '/shop/cabinet/favorites', '/shop/cabinet/purchase-history', '/shop/cabinet/orders/321', '/shop/cabinet/contact', '/shop/cabinet/shop-rules']
  for (const from of paths) for (const to of paths) {
    const app = setup()
    await app.begin(from, to)
    assert.equal(app.visible.value, false, `${from} -> ${to}`)
    assert.equal(app.timers.size, 0)
  }
})

test('cabinet query/hash navigation also skips the global transition', async () => {
  const app = setup()
  await app.begin('/shop/cabinet/', '/shop/cabinet/purchase-history?page=2#orders')
  assert.equal(app.visible.value, false)
  assert.equal(app.timers.size, 0)
})

test('entering cabinet shows the overlay only while a destination is still loading', async () => {
  for (const [from, to] of [['/shop/', '/shop/cabinet'], ['/shop/cabinet-other', '/shop/cabinet']]) {
    const app = setup()
    assert.equal(app.begin(from, to), undefined)
    app.commit(to)
    assert.equal(app.visible.value, false)
    await app.flush(150)
    assert.equal(app.visible.value, true)
    app.hooks['page:finish'](app.page())
    assert.equal(app.visible.value, false)
  }
})

test('query-only public navigation skips the overlay', async () => {
  const app = setup()
  app.begin('/catalog?page=1', '/catalog?page=2')
  app.commit('/catalog?page=2')
  assert.equal(app.visible.value, false)
  assert.equal(app.timers.size, 0)
})

test('internal navigation cancels a pending cabinet-entry reveal', async () => {
  const app = setup()
  app.begin('/shop/', '/shop/cabinet')
  app.commit('/shop/cabinet')
  assert.equal(app.timers.size, 1)
  await app.begin('/shop/cabinet', '/shop/cabinet/favorites')
  assert.equal(app.visible.value, false)
  assert.equal(app.timers.size, 0)
  app.hooks['page:finish'](app.page())
  assert.equal(app.timers.size, 0)
})

for (const failure of ['abort', 'router']) {
  test(`${failure} still releases the overlay`, async () => {
    const app = setup()
    app.begin('/shop/', '/shop/cabinet')
    await app.flush(150)
    assert.equal(app.visible.value, true)
    if (failure === 'abort') app.commit('/shop/cabinet', new Error('aborted'))
    else app.router.error(new Error('failed'), app.target())
    assert.equal(app.visible.value, false)
  })
}

test('only the cabinet parent owns the persistent shell', async () => {
  const parent = await readFile(new URL('../pages/cabinet.vue', import.meta.url), 'utf8')
  assert.match(parent, /<CabinetShell>\s*<NuxtPage :transition="contentTransition"\s*\/>\s*<\/CabinetShell>/)
  for (const path of ['index.vue', 'settings.vue', 'favorites.vue', 'purchase-history.vue', 'orders/[id].vue', 'contact.vue', 'shop-rules.vue']) {
    const child = await readFile(new URL(`../pages/cabinet/${path}`, import.meta.url), 'utf8')
    assert.doesNotMatch(child, /<\/?CabinetShell\b/)
  }
})

test('leaving cabinet for the storefront remains uncovered', async () => {
  const app = setup()
  app.begin('/shop/cabinet', '/shop/contacts')
  app.commit('/shop/contacts')
  await app.flush(1000)
  assert.equal(app.visible.value, false)
  assert.equal(app.timers.size, 0)
})
