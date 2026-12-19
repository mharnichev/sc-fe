import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript-test-api'

const source = await readFile(new URL('../pages/inventory/index.vue', import.meta.url), 'utf8')
const script = ts.transpileModule(source.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1].replace(/^import .*\n/gm, ''), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText

test('stock draft waits for Apply, restores on reopen and preserves unrelated query keys', async () => {
  const navigations = []
  const ref = value => ({ value })
  const noop = () => {}
  const globals = {
    provide: () => {},
    ref, computed: getter => ({ get value() { return getter() } }), watch: noop,
    onBeforeUnmount: noop, onBeforeRouteLeave: noop,
    useAuthStore: () => ({ user: { is_superuser: true } }),
    useBackofficeApi: () => ({}), useAssetUrl: () => value => value,
    useRoute: () => ({ query: { search: 'Shampoo', stock: 'available', page: '2', context: 'keep' } }),
    useRouter: () => ({ replace: async location => { navigations.push(location) } }),
    useAsyncData: async () => ({ data: ref(null), pending: ref(false), error: ref(null), refresh: noop }),
  }
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
  const state = await new AsyncFunction(...Object.keys(globals), `${script}; return { draft, resetDraft, applyFilters, stockFilter };`)(...Object.values(globals))
  state.draft.value = { search: 'Pending text', stock: 'backorder' }
  assert.equal(state.stockFilter.value, 'available')
  state.resetDraft()
  assert.deepEqual(state.draft.value, { search: 'Shampoo', stock: 'available' })
  state.draft.value.search = ''
  assert.deepEqual(navigations, [])
  await state.applyFilters()
  assert.deepEqual(navigations, [{ query: { stock: 'available', context: 'keep' } }])
})
