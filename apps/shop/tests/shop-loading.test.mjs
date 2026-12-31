import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript-test-api'

const source = await readFile(new URL('../composables/useShopLoading.ts', import.meta.url), 'utf8')
const code = ts.transpileModule(source.replaceAll('import.meta.server', 'server').replaceAll('import.meta.client', '!server'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText

function setup({ server = false, isHydrating = false } = {}) {
  const timers = new Map()
  const context = {
    exports: {}, server, useNuxtApp: () => ({ isHydrating }),
    setTimeout: (fn, delay) => { timers.set(fn, delay); return fn },
    clearTimeout: fn => timers.delete(fn),
  }
  vm.runInNewContext(code, context)
  return { ...context.exports, timers }
}

test('fast navigation returns live data immediately and cancels the skeleton timer', async () => {
  const { waitForShopData, timers } = setup()
  const request = Promise.resolve()
  const result = await waitForShopData([request])
  assert.equal(result[0], request)
  assert.equal(timers.size, 0)
})

test('a slow section can finish after the 150ms deadline without blocking the rest', async () => {
  const { waitForShopData, timers } = setup()
  let finish
  const request = new Promise(resolve => { finish = resolve })
  const page = waitForShopData([Promise.resolve(), request])
  const [[deadline, delay]] = timers
  assert.equal(delay, 150)
  deadline()
  const result = await page
  assert.equal(result[1], request)
  finish('ready')
  assert.equal(await result[1], 'ready')
})

test('SSR and hydration wait for all data without a timer', async () => {
  for (const options of [{ server: true }, { isHydrating: true }]) {
    const { waitForShopData, timers } = setup(options)
    let finish
    const request = new Promise(resolve => { finish = resolve })
    let rendered = false
    const page = waitForShopData([request]).then(() => { rendered = true })
    await Promise.resolve()
    assert.equal(rendered, false)
    assert.equal(timers.size, 0)
    finish()
    await page
    assert.equal(rendered, true)
  }
})
