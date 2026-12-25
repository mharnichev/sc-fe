import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript-test-api'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { computed, reactive, ref, watch } = createRequire(require.resolve('pinia'))('vue')

const read = path => readFile(new URL(path, import.meta.url), 'utf8')
const compile = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const moduleUrl = source => `data:text/javascript;base64,${Buffer.from(compile(source)).toString('base64')}`
const typesUrl = moduleUrl(await read('../types/attention.ts'))
const { attentionRole, parseAttentionPage } = await import(moduleUrl((await read('../utils/attention.ts')).replace("'~/types/attention'", JSON.stringify(typesUrl))))
const admin = { id: 41, is_active: true, is_superuser: true, role: 'admin' }
const event = (changes = {}) => ({ id: 31, kind: 'feedback', target: 'feedback', entity_id: 71, created_at: '2026-01-05T09:00:00Z', unread: true, read_at: null, priority: 'high', state: 'new', ...changes })

async function storeFixture(overrides = {}) {
  const calls = []
  const auth = reactive({ user: { ...admin }, sessionRevision: 1, principalTransitionRevision: 1, pendingPrincipalChange: null, principalCheckInProgress: false })
  let serverUnread = 1
  const api = {
    getAttentionUnread: async role => { calls.push(['count', role]); return { unread_count: serverUnread } },
    getAttentionEvents: async (role, query) => { calls.push(['list', role, query]); return { items: [event()], next_before: null } },
    readAttentionEvent: async (role, id) => { calls.push(['read', role, id]); serverUnread = 0; return { ok: true } },
    ...overrides,
  }
  const source = (await read('../stores/attention.ts')).replace(/^import .*\n/gm, '').replace('export const useAttentionStore = ', 'return ')
  const factory = new Function('defineStore', 'useAuthStore', 'useBackofficeApi', 'computed', 'ref', 'watch', 'attentionRole', 'parseAttentionPage', compile(source))(
    (_key, setup) => setup, () => auth, () => api, computed, ref, watch, attentionRole, parseAttentionPage,
  )
  return { store: factory(), auth, calls }
}

test('attention role requires active backend-supported principal, never infers a master from phone', () => {
  assert.equal(attentionRole(admin), 'admin')
  assert.equal(attentionRole({ ...admin, is_superuser: false }), null)
  assert.equal(attentionRole({ ...admin, is_superuser: false, role: 'master' }), 'master')
  assert.equal(attentionRole({ ...admin, is_superuser: false, role: null, master_id: 7 }), 'master')
  assert.equal(attentionRole({ ...admin, is_active: false }), null)
  assert.equal(attentionRole(null), null)
})

test('role DTO allowlist rejects cross-role, malformed and unknown events and removes unsolicited nested data', () => {
  const page = { items: [event({ body: { email: 'secret@example.test' }, arbitrary: 'token' }), event({ id: 32, kind: 'booking_rescheduled', target: 'booking' }), event({ id: -1 }), event({ id: 34, kind: 'unknown' })], next_before: null }
  const adminPage = parseAttentionPage(page, 'admin')
  assert.equal(adminPage.items.length, 1)
  assert.equal('body' in adminPage.items[0], false)
  assert.equal('arbitrary' in adminPage.items[0], false)
  const masterPage = parseAttentionPage(page, 'master')
  assert.equal(masterPage.items.length, 1)
  assert.equal(masterPage.items[0].target, 'booking')
  assert.equal('state' in masterPage.items[0], false)
  assert.equal('priority' in masterPage.items[0], false)
  assert.throws(() => parseAttentionPage({ items: [], next_before: 'url' }, 'admin'))
})

test('opening/listing uses GET only; explicit read is personal and repeat activation is idempotent', async () => {
  const { store, calls } = await storeFixture()
  await store.load()
  await store.refreshCount()
  assert.equal(calls.filter(call => call[0] === 'read').length, 0)
  assert.equal(store.unread.value, 1)
  assert.equal(await store.markRead(store.items.value[0]), true)
  assert.equal(store.items.value[0].state, 'new')
  assert.equal(store.items.value[0].unread, false)
  assert.equal(store.unread.value, 0)
  assert.equal(await store.markRead(store.items.value[0]), true)
  assert.deepEqual(calls.filter(call => call[0] === 'read'), [['read', 'admin', 31]])
  assert.equal(store.items.value.length, 1, 'viewed history remains in state')
})

test('principal change immediately clears cached notifications and ignores old in-flight responses', async () => {
  let finish
  const { store, auth, calls } = await storeFixture({ getAttentionEvents: () => new Promise(resolve => { finish = resolve }) })
  const pending = store.load()
  auth.user = { id: 42, is_active: true, is_superuser: false, role: 'master' }
  assert.equal(store.items.value.length, 0)
  assert.equal(store.unread.value, 0)
  finish({ items: [event()], next_before: null })
  await pending
  assert.equal(store.items.value.length, 0)
  await store.refreshCount()
  assert.deepEqual(calls.at(-1), ['count', 'master'])
})

test('post-read count reconciles after an earlier stale unread request completes', async () => {
  let finish
  let counts = 0
  const { store } = await storeFixture({ getAttentionUnread: async () => {
    counts++
    if (counts === 1) return new Promise(resolve => { finish = resolve })
    return { unread_count: 0 }
  } })
  await store.load()
  const beforeRead = store.refreshCount(true)
  const read = store.markRead(store.items.value[0])
  await Promise.resolve()
  finish({ unread_count: 1 })
  await beforeRead
  await read
  assert.equal(store.unread.value, 0)
  assert.equal(counts, 2)
})

test('failed read preserves unread item and does not resolve the business task', async () => {
  const { store } = await storeFixture({ readAttentionEvent: async () => { throw new Error('offline') } })
  await store.load()
  assert.equal(await store.markRead(store.items.value[0]), false)
  assert.equal(store.items.value[0].unread, true)
  assert.equal(store.items.value[0].state, 'new')
  assert.ok(store.error.value)
})
