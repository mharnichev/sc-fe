import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import test from 'node:test'
import ts from 'typescript'

const source = readFileSync(new URL('../composables/useApi.ts', import.meta.url), 'utf8')
  .replace(/^import .*\n/, '')
  .replaceAll('import.meta.client', 'true')
  .replaceAll('import.meta.server', 'false')
const compile = code => ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.None } }).outputText
const inputSafety = {}
const inputSafetySource = readFileSync(new URL('../utils/inputSafety.ts', import.meta.url), 'utf8')
vm.runInNewContext(compile(inputSafetySource), { exports: inputSafety })

const makeApi = () => {
  const states = new Map()
  const globalThisMock = { crypto: { randomUUID: () => 'visitor-test' } }
  const context = vm.createContext({
    ...inputSafety,
    Headers,
    exports: {},
    Date,
    Math,
    globalThis: globalThisMock,
    useRuntimeConfig: () => ({ public: { apiBase: '/api/v1' } }),
    useState: (key, init) => { if (!states.has(key)) states.set(key, { value: init() }); return states.get(key) },
    localStorage: { getItem: () => null, setItem() {} },
    $fetch: { create: config => config },
  })
  vm.runInContext(compile(source) + '\nglobalThis.api = useApi()', context)
  return globalThisMock.api
}

test('customer session requests use same-origin cookies without an Authorization header', () => {
  const api = makeApi()
  const options = { method: 'POST', body: { phone: '+380991234567', otp_code: '123456' }, headers: { 'X-Request-ID': 'test' } }
  api.onRequest({ request: '/public/customers/auth/verify-session', options })
  assert.equal(options.credentials, 'same-origin')
  assert.equal(options.cache, 'no-store')
  assert.equal(new Headers(options.headers).has('Authorization'), false)
})

test('guest payment tokens omit customer cookies to preserve guest authorization', () => {
  const api = makeApi()
  const options = { method: 'POST', headers: { 'X-Order-Payment-Token': 'guest-payment-only' } }
  api.onRequest({ request: '/public/orders/42/online-payment', options })
  assert.equal(options.credentials, 'omit')
  assert.equal(new Headers(options.headers).has('Authorization'), false)
})
