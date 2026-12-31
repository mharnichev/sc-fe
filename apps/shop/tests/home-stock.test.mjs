import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import test from 'node:test'
import ts from 'typescript-test-api'

test('home requests in-stock goods on initial load and load more', async () => {
  const source = await readFile(new URL('../pages/index.vue', import.meta.url), 'utf8')
  const script = source.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1]
  const calls = []
  const page = { items: [{ id: 1 }], total: 3 }
  let listing
  let pageMeta
  const context = {
    useRequestEvent: () => undefined,
    definePageMeta: value => { pageMeta = value },
    useCatalogDomain: () => ({
      getProductsPage: async query => { calls.push(query); return page },
      getBrands: async () => [],
    }),
    useShopLocale: () => ({ terms: { value: {} } }),
    waitForShopData: requests => Promise.all(requests),
    useAsyncData: async (_key, load) => ({ data: { value: await load() }, pending: { value: false } }),
    ref: value => ({ value }),
    reactive: value => value,
    computed: getter => ({ get value() { return getter() } }),
    watch: (data, callback) => callback(data.value),
    useSeo: () => ({ value: 'https://soulcuts.com.ua/shop/' }),
    useCatalogItemList: (entries, canonical) => { listing = { entries, canonical } },
  }
  const compiled = ts.transpileModule(script.replace(/^import .*$/gm, ''), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText.replace(/export \{\};?/, '')
  await vm.runInNewContext(`(async () => { ${compiled}; await fetchGoods() })()`, context)
  assert.equal(typeof pageMeta.middleware, 'function')
  assert.equal(listing.canonical.value, 'https://soulcuts.com.ua/shop/')
  assert.equal(listing.entries.value.length, 2)
  const goodsCalls = calls.filter(query => !query.is_top)
  assert.equal(goodsCalls.length, 2)
  assert.equal(goodsCalls[0].in_stock, true)
  assert.equal(goodsCalls[0].offset, 0)
  assert.equal(goodsCalls[1].in_stock, true)
  assert.equal(goodsCalls[1].offset, 1)
})
