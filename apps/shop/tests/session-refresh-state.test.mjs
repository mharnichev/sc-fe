import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import test from 'node:test'
import ts from 'typescript-test-api'

const response = (generation, accessTtl) => ({
  session_generation: generation.repeat(32),
  server_time: new Date().toISOString(),
  access_expires_at: new Date(Date.now() + accessTtl).toISOString(),
  idle_expires_at: new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
  absolute_expires_at: new Date(Date.now() + 365 * 86400 * 1000).toISOString(),
})

for (const app of [
  { name: 'shop', path: '../utils/sessionRefreshState.ts', set: 'setCustomerSessionAccessLease', get: 'getSharedCustomerSessionRenewalMetadata', clear: 'clearCustomerSessionAccessLease', bind: 'bindCustomerSessionAccessLease', maxAccessTtl: 15 * 60 * 1000 },
  { name: 'backoffice', path: '../../backoffice/utils/sessionRefreshState.ts', set: 'setAdminSessionAccessLease', get: 'getSharedAdminSessionRenewalMetadata', clear: 'clearAdminSessionAccessLease', bind: 'bindAdminSessionAccessLease', maxAccessTtl: 5 * 60 * 1000 },
]) {
  test(`${app.name} shared metadata from another session is ignored without deleting the current record`, async () => {
    const source = (await readFile(new URL(app.path, import.meta.url), 'utf8')).replace(/^import .*\n/m, '')
    const values = new Map()
    const makeSessionState = () => {
      const exports = {}
      const context = vm.createContext({
        exports,
        Date,
        window: { localStorage: {
        getItem: key => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
        removeItem: key => values.delete(key),
        } },
      })
      vm.runInContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.None } }).outputText, context)
      return exports
    }
    const firstTab = makeSessionState()
    const secondTab = makeSessionState()
    const setLease = firstTab[app.set]
    const getSharedMetadata = firstTab[app.get]
    assert.equal(typeof setLease, 'function')
    assert.equal(typeof getSharedMetadata, 'function')

    setLease(1, response('a', app.maxAccessTtl - 1000))
    secondTab[app.set](2, response('b', app.maxAccessTtl - 1000))
    const currentRecord = [...values.values()][0]
    assert.equal(getSharedMetadata('a'.repeat(32)), null)
    assert.equal([...values.values()][0], currentRecord)
    firstTab[app.clear]()
    assert.equal([...values.values()][0], currentRecord)
    assert.equal(secondTab[app.get]('b'.repeat(32)).session_generation, 'b'.repeat(32))
  })

  test(`${app.name} rejects expired or implausibly long access metadata`, async () => {
    const source = (await readFile(new URL(app.path, import.meta.url), 'utf8')).replace(/^import .*\n/m, '')
    const values = new Map()
    const exports = {}
    const context = vm.createContext({
      exports,
      Date,
      window: { localStorage: {
        getItem: key => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
        removeItem: key => values.delete(key),
      } },
    })
    vm.runInContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.None } }).outputText, context)
    const now = Date.now()
    const expired = response('c', 1000)
    expired.server_time = new Date(now).toISOString()
    expired.access_expires_at = new Date(now).toISOString()
    expired.idle_expires_at = new Date(now + 60000).toISOString()
    expired.absolute_expires_at = new Date(now + 120000).toISOString()
    assert.equal(exports[app.set](1, expired), null)
    const implausiblyLong = response('d', app.maxAccessTtl + 60000)
    assert.equal(exports[app.set](1, implausiblyLong), null)
    assert.equal(values.size, 0)
  })

  test(`${app.name} binds an unbound access lease only to the same session generation`, async () => {
    const source = (await readFile(new URL(app.path, import.meta.url), 'utf8')).replace(/^import .*\n/m, '')
    const exports = {}
    const context = vm.createContext({ exports, Date, window: { localStorage: { getItem: () => null, setItem() {}, removeItem() {} } } })
    vm.runInContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.None } }).outputText, context)
    exports[app.set](null, response('a', app.maxAccessTtl - 1000))
    assert.equal(exports[app.bind](12, 'b'.repeat(32)), null)
    assert.equal(exports[app.bind](12, 'a'.repeat(32)).principalId, 12)
  })
}
