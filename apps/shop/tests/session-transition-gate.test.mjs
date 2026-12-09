import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript-test-api'

let sequence = 0
const importSource = source => import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText).toString('base64')}#${sequence++}`)
const deferred = () => {
  let resolve
  const promise = new Promise(accept => { resolve = accept })
  return { promise, resolve }
}

test('cookie transitions serialize across stores while read-only bootstrap needs no Web Locks', async () => {
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const firstEntered = deferred()
  const releaseFirst = deferred()
  const events = []
  let previous = Promise.resolve()
  const locks = {
    request(name, options, callback) {
      assert.equal(name, 'soulcuts:cookie-session-transition:v1')
      assert.equal(options.mode, 'exclusive')
      const current = previous.then(callback)
      previous = current.then(() => {}, () => {})
      return current
    },
  }

  try {
    Object.defineProperty(globalThis, 'navigator', { value: { locks }, configurable: true })
    const gate = await importSource(await readFile(new URL('../../../packages/shared-utils/src/sessionTransitionGate.ts', import.meta.url), 'utf8'))
    const first = gate.runSessionTransition({}, async () => {
      events.push('first-start')
      firstEntered.resolve()
      await releaseFirst.promise
      events.push('first-end')
    })
    await firstEntered.promise
    const second = gate.runSessionTransition({}, async () => { events.push('second-start') })
    const bootstrap = gate.runSessionBootstrap({}, async () => { events.push('bootstrap-start') })
    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual(events, ['first-start', 'bootstrap-start'])

    releaseFirst.resolve()
    await Promise.all([first, second, bootstrap])
    assert.deepEqual(events, ['first-start', 'bootstrap-start', 'first-end', 'second-start'])

    let transitionStarted = false
    Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true })
    await gate.runSessionBootstrap({}, async () => { events.push('unlocked-bootstrap') })
    assert.equal(events.at(-1), 'unlocked-bootstrap')
    await assert.rejects(
      gate.runSessionTransition({}, async () => { transitionStarted = true }),
      error => error.name === 'SessionTransitionLockUnavailableError',
    )
    assert.equal(transitionStarted, false)
  }
  finally {
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator)
    else delete globalThis.navigator
  }
})
