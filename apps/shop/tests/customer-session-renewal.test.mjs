import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript-test-api'

let sequence = 0
const importSource = source => import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText).toString('base64')}#${sequence++}`)
const source = (await readFile(new URL('../utils/customerSessionRenewal.ts', import.meta.url), 'utf8'))
  .replace(/^import .*\n/m, '')
const { createCustomerSessionRenewalCoordinator } = await importSource(source)

const deferred = () => {
  let resolve
  let reject
  const promise = new Promise((accept, fail) => { resolve = accept; reject = fail })
  return { promise, resolve, reject }
}

const createTimers = now => {
  let nextId = 0
  const timers = new Map()
  return {
    timers,
    setTimer(callback, delayMs) {
      const id = ++nextId
      timers.set(id, { at: now.value + delayMs, callback })
      return id
    },
    clearTimer(id) { timers.delete(id) },
    async advance(delayMs) {
      const target = now.value + delayMs
      while (true) {
        const due = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0]
        if (!due || due[1].at > target) break
        timers.delete(due[0])
        now.value = due[1].at
        due[1].callback()
        await new Promise(resolve => setImmediate(resolve))
      }
      now.value = target
      await new Promise(resolve => setImmediate(resolve))
    },
  }
}

const metadata = (now, { expiresIn = 7 * 86400000, renewIn = 1000, absoluteIn = 30 * 86400000 } = {}) => {
  const accessIn = renewIn === null ? expiresIn : Math.max(1000, renewIn + 30000)
  const idleIn = Math.max(expiresIn, accessIn + 60000)
  return {
    session_generation: 'a'.repeat(32),
    server_time: new Date(now).toISOString(),
    access_expires_at: new Date(now + accessIn).toISOString(),
    idle_expires_at: new Date(now + idleIn).toISOString(),
    absolute_expires_at: new Date(now + Math.max(absoluteIn, idleIn + 60000)).toISOString(),
  }
}

const setup = (overrides = {}) => {
  const now = { value: Date.now() }
  const clock = createTimers(now)
  const state = { principalId: 7, sessionRevision: 1, authenticated: true, blocked: false }
  const calls = []
  const broadcasts = []
  const revalidations = []
  const coordinator = createCustomerSessionRenewalCoordinator({
    getSnapshot: () => ({ ...state }),
    renew: async (principalId, recentUserActivity) => {
      calls.push({ principalId, recentUserActivity })
      return metadata(now.value)
    },
    withTransitionLock: operation => operation(),
    revalidate: async () => { revalidations.push(true) },
    broadcastRenewed: () => broadcasts.push(true),
    canInteract: () => true,
    now: () => now.value,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    ...overrides,
  })
  return { coordinator, now, clock, state, calls, broadcasts, revalidations }
}

test('renewal timer extends only after recent trusted activity', async () => {
  const ctx = setup({
    renew: async (principalId, recentUserActivity) => {
      ctx.calls.push({ principalId, recentUserActivity })
      return metadata(ctx.now.value, { expiresIn: 7 * 86400000 + (ctx.calls.length > 1 ? 1000 : 0), renewIn: 1000 })
    },
  })
  await ctx.coordinator.start()
  assert.deepEqual(ctx.calls, [{ principalId: 7, recentUserActivity: false }])
  await ctx.coordinator.noteUserActivity()
  await ctx.clock.advance(1000)
  assert.deepEqual(ctx.calls, [
    { principalId: 7, recentUserActivity: false },
    { principalId: 7, recentUserActivity: true },
  ])
  assert.deepEqual(ctx.broadcasts, [true])

  const idle = setup({
    renew: async (principalId, recentUserActivity) => {
      idle.calls.push({ principalId, recentUserActivity })
      return metadata(idle.now.value, { renewIn: 6 * 60 * 1000 })
    },
  })
  await idle.coordinator.start()
  await idle.coordinator.noteUserActivity()
  await idle.clock.advance(6 * 60 * 1000)
  assert.deepEqual(idle.calls, [
    { principalId: 7, recentUserActivity: false },
    { principalId: 7, recentUserActivity: false },
  ])
  await idle.coordinator.noteUserActivity()
  assert.equal(idle.calls.length, 2)
  assert.equal(idle.calls[1].recentUserActivity, false)
  assert.equal(idle.calls[0].recentUserActivity, false)
})

test('metadata-only checks do not extend or spin when access is inside the refresh window', async () => {
  const ctx = setup({ renew: async (principalId, recentUserActivity) => {
    ctx.calls.push({ principalId, recentUserActivity })
    return metadata(ctx.now.value, { renewIn: 0 })
  } })
  await ctx.coordinator.start()
  assert.deepEqual(ctx.calls, [{ principalId: 7, recentUserActivity: false }])
  assert.equal(ctx.clock.timers.size, 1)
  await ctx.coordinator.syncMetadata()
  assert.equal(ctx.calls.length, 2)
  assert.equal(ctx.clock.timers.size, 1)
  await ctx.coordinator.noteUserActivity()
  assert.equal(ctx.calls[2].recentUserActivity, true)
})

test('network retry repeats only a renewal request while recent activity remains', async () => {
  const ctx = setup({ renew: async (principalId, recentUserActivity) => {
    ctx.calls.push({ principalId, recentUserActivity })
    if (ctx.calls.length === 2) throw new Error('offline')
    return metadata(ctx.now.value, { renewIn: ctx.calls.length === 1 ? 0 : 10000 })
  } })
  await ctx.coordinator.start()
  await ctx.coordinator.noteUserActivity()
  assert.deepEqual(ctx.calls, [
    { principalId: 7, recentUserActivity: false },
    { principalId: 7, recentUserActivity: true },
  ])
  assert.equal(ctx.clock.timers.size, 1)
  await ctx.clock.advance(1000)
  assert.deepEqual(ctx.calls, [
    { principalId: 7, recentUserActivity: false },
    { principalId: 7, recentUserActivity: true },
    { principalId: 7, recentUserActivity: true },
  ])
  assert.equal(ctx.clock.timers.size, 1)
})

test('absolute-cap metadata waits until expiry and checks the session once', async () => {
  const ctx = setup({ renew: async (principalId, recentUserActivity) => {
    ctx.calls.push({ principalId, recentUserActivity })
    if (ctx.calls.length > 1) throw { response: { status: 401 } }
    const expiresAt = new Date(ctx.now.value + 1000).toISOString()
    return { session_generation: 'a'.repeat(32), server_time: new Date(ctx.now.value).toISOString(), access_expires_at: expiresAt, idle_expires_at: expiresAt, absolute_expires_at: expiresAt }
  } })
  await ctx.coordinator.start()
  await ctx.clock.advance(1001)
  assert.deepEqual(ctx.revalidations, [true])
  assert.deepEqual(ctx.calls, [
    { principalId: 7, recentUserActivity: false },
    { principalId: 7, recentUserActivity: false },
  ])
  assert.equal(ctx.clock.timers.size, 0)
})

test('idle expiry metadata gets one non-extending check when nobody interacted', async () => {
  const ctx = setup({ renew: async (principalId, recentUserActivity) => {
    ctx.calls.push({ principalId, recentUserActivity })
    if (ctx.calls.length > 1) throw { response: { status: 401 } }
    return metadata(ctx.now.value, { expiresIn: 1000, renewIn: 0 })
  } })
  await ctx.coordinator.start()
  assert.equal(ctx.clock.timers.size, 1)
  await ctx.clock.advance(1001)
  assert.deepEqual(ctx.calls, [
    { principalId: 7, recentUserActivity: false },
    { principalId: 7, recentUserActivity: false },
  ])
  assert.deepEqual(ctx.revalidations, [true])
  assert.equal(ctx.clock.timers.size, 0)
  await ctx.coordinator.syncMetadata()
  assert.equal(ctx.calls.length, 2)
})

test('late renewal signal from customer A cannot install A metadata after switch to B', async () => {
  const lateARenewal = deferred()
  const now = { value: Date.now() }
  const clock = createTimers(now)
  const state = { principalId: 7, sessionRevision: 1, authenticated: true, blocked: false }
  const calls = []
  const broadcasts = []
  let callCount = 0
  const coordinator = createCustomerSessionRenewalCoordinator({
    getSnapshot: () => ({ ...state }),
    renew: (principalId, recentUserActivity) => {
      calls.push({ principalId, recentUserActivity })
      if (++callCount === 1) return Promise.resolve(metadata(now.value, { expiresIn: 7 * 86400000, renewIn: 0 }))
      if (callCount === 2) return lateARenewal.promise
      return Promise.resolve(metadata(now.value, { expiresIn: 8 * 86400000, renewIn: 90000 }))
    },
    withTransitionLock: operation => operation(),
    revalidate: async () => {},
    broadcastRenewed: () => broadcasts.push(true),
    canInteract: () => true,
    now: () => now.value,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
  })
  await coordinator.start()
  const customerARenewal = coordinator.noteUserActivity()
  state.principalId = 8
  state.sessionRevision = 2
  const delayedSignal = coordinator.syncMetadata()
  lateARenewal.resolve(metadata(now.value, { expiresIn: 29 * 86400000, renewIn: 200000 }))
  await Promise.all([customerARenewal, delayedSignal])
  assert.deepEqual(calls, [
    { principalId: 7, recentUserActivity: false },
    { principalId: 7, recentUserActivity: true },
    { principalId: 8, recentUserActivity: false },
  ])
  assert.deepEqual(broadcasts, [])
  assert.equal(Math.min(...[...clock.timers.values()].map(timer => timer.at)), now.value + 90000)
})

test('same-customer session signal waits for stale 401, then checks the current cookie without guarding', async () => {
  const staleRenewal = deferred()
  const now = { value: Date.now() }
  const clock = createTimers(now)
  const state = { principalId: 7, sessionRevision: 4, authenticated: true, blocked: false }
  const calls = []
  const revalidations = []
  const coordinator = createCustomerSessionRenewalCoordinator({
    getSnapshot: () => ({ ...state }),
    renew: (principalId, recentUserActivity) => {
      calls.push({ principalId, recentUserActivity })
      if (calls.length === 2) return staleRenewal.promise
      return Promise.resolve(metadata(now.value, { renewIn: calls.length === 1 ? 0 : 10000 }))
    },
    withTransitionLock: operation => operation(),
    revalidate: async () => { revalidations.push(true) },
    broadcastRenewed: () => {},
    canInteract: () => true,
    now: () => now.value,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
  })
  await coordinator.start()
  // A real interaction starts a renewal that will receive a stale 401 after another tab logs in again.
  const oldRenewal = coordinator.noteUserActivity()
  const signalCheck = coordinator.checkAfterSessionSignal()
  staleRenewal.reject({ response: { status: 401 } })
  await Promise.all([oldRenewal, signalCheck])

  assert.deepEqual(calls, [
    { principalId: 7, recentUserActivity: false },
    { principalId: 7, recentUserActivity: true },
    { principalId: 7, recentUserActivity: false },
  ])
  assert.equal(state.sessionRevision, 4)
  assert.deepEqual(revalidations, [])
})

test('switch to customer B waits for A renewal then makes a fresh bound check and guards on 409', async () => {
  const staleRenewal = deferred()
  const now = { value: Date.now() }
  const clock = createTimers(now)
  const state = { principalId: 7, sessionRevision: 1, authenticated: true, blocked: false }
  const calls = []
  const revalidations = []
  const broadcasts = []
  const coordinator = createCustomerSessionRenewalCoordinator({
    getSnapshot: () => ({ ...state }),
    renew: (principalId, recentUserActivity) => {
      calls.push({ principalId, recentUserActivity })
      if (calls.length === 2) return staleRenewal.promise
      if (principalId === 8) return Promise.reject({ response: { status: 409 } })
      return Promise.resolve(metadata(now.value, { renewIn: 0 }))
    },
    withTransitionLock: operation => operation(),
    revalidate: async () => { revalidations.push(true) },
    broadcastRenewed: () => broadcasts.push(true),
    canInteract: () => true,
    now: () => now.value,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
  })
  await coordinator.start()
  const oldRenewal = coordinator.noteUserActivity()
  state.principalId = 8
  state.sessionRevision = 2
  const signalCheck = coordinator.checkAfterSessionSignal()
  staleRenewal.resolve(metadata(now.value, { expiresIn: 20 * 86400000, renewIn: 10000 }))
  await Promise.all([oldRenewal, signalCheck])

  assert.deepEqual(calls, [
    { principalId: 7, recentUserActivity: false },
    { principalId: 7, recentUserActivity: true },
    { principalId: 8, recentUserActivity: false },
  ])
  assert.deepEqual(broadcasts, [])
  assert.deepEqual(revalidations, [true])
})

test('logout signal waits for stale renewal then checks the cookie and guards on 401', async () => {
  const staleRenewal = deferred()
  const now = { value: Date.now() }
  const clock = createTimers(now)
  const state = { principalId: 7, sessionRevision: 1, authenticated: true, blocked: false }
  const calls = []
  const revalidations = []
  const coordinator = createCustomerSessionRenewalCoordinator({
    getSnapshot: () => ({ ...state }),
    renew: (principalId, recentUserActivity) => {
      calls.push({ principalId, recentUserActivity })
      if (calls.length === 2) return staleRenewal.promise
      if (calls.length === 3) return Promise.reject({ response: { status: 401 } })
      return Promise.resolve(metadata(now.value, { renewIn: 0 }))
    },
    withTransitionLock: operation => operation(),
    revalidate: async () => { revalidations.push(true) },
    broadcastRenewed: () => {},
    canInteract: () => true,
    now: () => now.value,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
  })
  await coordinator.start()
  const oldRenewal = coordinator.noteUserActivity()
  const signalCheck = coordinator.checkAfterSessionSignal()
  staleRenewal.resolve(metadata(now.value, { expiresIn: 20 * 86400000, renewIn: 10000 }))
  await Promise.all([oldRenewal, signalCheck])

  assert.deepEqual(calls, [
    { principalId: 7, recentUserActivity: false },
    { principalId: 7, recentUserActivity: true },
    { principalId: 7, recentUserActivity: false },
  ])
  assert.deepEqual(revalidations, [true])
})

test('401 and 409 revalidate without retrying renewal', async t => {
  for (const status of [401, 409]) {
    await t.test(String(status), async () => {
      const ctx = setup({ renew: async (principalId, recentUserActivity) => {
        ctx.calls.push({ principalId, recentUserActivity })
        throw { response: { status } }
      } })
      await ctx.coordinator.start()
      assert.deepEqual(ctx.revalidations, [true])
      assert.deepEqual(ctx.calls, [{ principalId: 7, recentUserActivity: false }])
      assert.equal(ctx.clock.timers.size, 0)
    })
  }
})

test('logout while renewal is in flight ignores its stale response', async () => {
  const response = deferred()
  const ctx = setup({ renew: async (principalId, recentUserActivity) => {
    ctx.calls.push({ principalId, recentUserActivity })
    return response.promise
  } })
  const pending = ctx.coordinator.start()
  ctx.state.principalId = null
  ctx.state.authenticated = false
  ctx.state.sessionRevision++
  ctx.coordinator.stop()
  response.resolve(metadata(ctx.now.value))
  await pending
  assert.deepEqual(ctx.broadcasts, [])
  assert.equal(ctx.clock.timers.size, 0)
  assert.deepEqual(ctx.revalidations, [])
})
