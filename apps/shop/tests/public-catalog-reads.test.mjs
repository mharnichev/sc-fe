import assert from 'node:assert/strict'
import test from 'node:test'
import { catalogRetryAfter, isPublicCatalogRead, readPublicCatalog } from '../utils/inflightPublicCatalogReads.ts'

test('only plain list queries qualify for shared SSR reads', () => {
  const path = '/public/products/catalog'
  assert.equal(isPublicCatalogRead(path, { query: { offset: 20 } }), true)
  for (const options of [{ method: 'POST' }, { headers: {} }, { baseURL: '/other' }, { credentials: 'include' }]) {
    assert.equal(isPublicCatalogRead(path, options), false)
  }
  assert.equal(isPublicCatalogRead('/public/customers/cart'), false)
  assert.equal(isPublicCatalogRead('/public/products/search'), false)
})

test('overlapping reads share work, keep isolated results and fetch again after completion', async () => {
  let calls = 0
  const load = async () => ({ products: [{ price: ++calls }] })
  const read = () => readPublicCatalog('page', AbortSignal.timeout(1000), load)
  const [first, second] = await Promise.all([read(), read()])
  first.products[0].price = 42
  assert.equal(second.products[0].price, 1)
  assert.equal((await read()).products[0].price, 2)
})

test('one expired render does not cancel its peers and failures are never reused', async () => {
  const first = new AbortController()
  const upstream = Promise.withResolvers()
  let signal
  const load = s => { signal = s; return upstream.promise }
  const timed = readPublicCatalog('brands', first.signal, load)
  const active = readPublicCatalog('brands', AbortSignal.timeout(1000), load)
  first.abort()
  await assert.rejects(timed, { name: 'AbortError' })
  assert.equal(signal.aborted, false)
  upstream.reject(new Error('unavailable'))
  await assert.rejects(active, /unavailable/)
  assert.equal(await readPublicCatalog('brands', AbortSignal.timeout(1000), async () => 1), 1)
})

test('SSR keeps the API retry window only for rate-limited reads', () => {
  const failure = status => Object.assign(new Error(), {
    response: new Response(null, { status, headers: { 'Retry-After': '17' } }),
  })
  assert.equal(catalogRetryAfter(failure(429)), '17')
  assert.equal(catalogRetryAfter(failure(503)), undefined)
  assert.equal(catalogRetryAfter(new Error('timeout')), undefined)
})
