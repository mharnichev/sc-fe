import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript-test-api'
import vm from 'node:vm'

let sequence = 0
const importSource = source => import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText).toString('base64')}#${sequence++}`)
const readSource = path => readFile(new URL(path, import.meta.url), 'utf8')
const deferred = () => {
  let resolve
  let reject
  const promise = new Promise((accept, fail) => { resolve = accept; reject = fail })
  return { promise, resolve, reject }
}
const metadata = (now, { expiresIn = 7 * 86400000, renewIn = 0, absoluteIn = 30 * 86400000 } = {}) => {
  const accessIn = renewIn === null ? expiresIn : Math.max(1000, renewIn + 30000)
  const idleIn = Math.max(expiresIn, accessIn + 60000)
  return {
    session_generation: 'c'.repeat(32),
    server_time: new Date(now).toISOString(),
    access_expires_at: new Date(now + accessIn).toISOString(),
    idle_expires_at: new Date(now + idleIn).toISOString(),
    absolute_expires_at: new Date(now + Math.max(absoluteIn, idleIn + 60000)).toISOString(),
  }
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

for (const app of [
  {
    name: 'customer',
    utility: '../utils/customerSessionRenewal.ts',
    plugin: '../plugins/customer-session-sync.client.ts',
    factory: 'createCustomerSessionRenewalCoordinator',
    authStore: 'useCustomerAuthStore',
    sessionKey: 'customer',
    changedSignal: 'customer-session-changed',
    renewedSignal: 'customer-session-renewed',
    path: '/public/customers/auth/session/renew',
  },
  {
    name: 'admin',
    utility: '../../backoffice/utils/sessionRenewal.ts',
    plugin: '../../backoffice/plugins/session-sync.client.ts',
    factory: 'createAdminSessionRenewalCoordinator',
    authStore: 'useAuthStore',
    sessionKey: 'user',
    changedSignal: 'backoffice-session-changed',
    renewedSignal: 'backoffice-session-renewed',
    path: '/backoffice/auth/session/renew',
  },
]) {
  test(`${app.name} session signal ignores stale renewal failures and rechecks the current cookie`, async () => {
    const source = (await readSource(app.utility)).replace(/^import .*\n/m, '')
    const { [app.factory]: createCoordinator } = await importSource(source)
    const oldRequest = deferred()
    const now = { value: Date.now() }
    const state = { principalId: 7, sessionRevision: 4, authenticated: true, blocked: false }
    const calls = []
    const guards = []
    const coordinator = createCoordinator({
      getSnapshot: () => ({ ...state }),
      renew: (principalId, recentUserActivity) => {
        calls.push({ principalId, recentUserActivity })
        if (calls.length === 2) return oldRequest.promise
        return Promise.resolve(metadata(now.value, { renewIn: calls.length === 1 ? 0 : 10000 }))
      },
      withTransitionLock: operation => operation(),
      revalidate: async () => { guards.push(true) },
      broadcastRenewed: () => {},
      canInteract: () => true,
      now: () => now.value,
      setTimer: () => 1,
      clearTimer: () => {},
    })

    await coordinator.start()
    const staleRenewal = coordinator.noteUserActivity()
    const check = coordinator.checkAfterSessionSignal()
    const laterSignalCheck = coordinator.checkAfterSessionSignal()
    oldRequest.reject({ response: { status: 401 } })
    await Promise.all([staleRenewal, check, laterSignalCheck])

    assert.deepEqual(calls, [
      { principalId: 7, recentUserActivity: false },
      { principalId: 7, recentUserActivity: true },
      { principalId: 7, recentUserActivity: false },
    ])
    assert.equal(state.sessionRevision, 4)
    assert.deepEqual(guards, [])
  })

  test(`${app.name} session signal retries lock and network failures with metadata only, then resumes online`, async () => {
    const source = (await readSource(app.utility)).replace(/^import .*\n/m, '')
    const { [app.factory]: createCoordinator } = await importSource(source)
    const now = { value: Date.now() }
    const clock = createTimers(now)
    const state = { principalId: 7, sessionRevision: 1, authenticated: true, blocked: false }
    const calls = []
    const guards = []
    let lockFailures = 0
    let offline = false
    const coordinator = createCoordinator({
      getSnapshot: () => ({ ...state }),
      renew: async (principalId, recentUserActivity) => {
        calls.push({ principalId, recentUserActivity })
        if (offline) throw new Error('offline')
        return metadata(now.value, { renewIn: 10 * 60 * 1000 })
      },
      withTransitionLock: operation => {
        if (lockFailures > 0) {
          lockFailures--
          return Promise.reject(Object.assign(new Error('lock timeout'), { name: 'SessionTransitionLockTimeoutError' }))
        }
        return operation()
      },
      revalidate: async () => { guards.push(true) },
      broadcastRenewed: () => {},
      canInteract: () => true,
      now: () => now.value,
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
    })

    await coordinator.start()
    lockFailures = 1
    offline = true
    await coordinator.checkAfterSessionSignal()
    await clock.advance(1000)
    await clock.advance(5000)
    await clock.advance(15000)
    await clock.advance(30000)

    assert.deepEqual(calls, Array.from({ length: 5 }, () => ({ principalId: 7, recentUserActivity: false })))
    assert.deepEqual(guards, [])
    assert.equal(clock.timers.size, 1)

    offline = false
    await coordinator.syncMetadata()
    assert.deepEqual(calls, Array.from({ length: 6 }, () => ({ principalId: 7, recentUserActivity: false })))
    assert.deepEqual(guards, [])
    assert.equal(clock.timers.size, 1)
  })

  test(`${app.name} account switch waits for old renewal and guards only on a fresh bound 409`, async () => {
    const source = (await readSource(app.utility)).replace(/^import .*\n/m, '')
    const { [app.factory]: createCoordinator } = await importSource(source)
    const oldRequest = deferred()
    const now = { value: Date.now() }
    const state = { principalId: 7, sessionRevision: 1, authenticated: true, blocked: false }
    const calls = []
    const guards = []
    const broadcasts = []
    const coordinator = createCoordinator({
      getSnapshot: () => ({ ...state }),
      renew: (principalId, recentUserActivity) => {
        calls.push({ principalId, recentUserActivity })
        if (calls.length === 2) return oldRequest.promise
        if (principalId === 8) return Promise.reject({ response: { status: 409 } })
        return Promise.resolve(metadata(now.value))
      },
      withTransitionLock: operation => operation(),
      revalidate: async () => { guards.push(true) },
      broadcastRenewed: () => broadcasts.push(true),
      canInteract: () => true,
      now: () => now.value,
      setTimer: () => 1,
      clearTimer: () => {},
    })

    await coordinator.start()
    const staleRenewal = coordinator.noteUserActivity()
    state.principalId = 8
    state.sessionRevision = 2
    const check = coordinator.checkAfterSessionSignal()
    oldRequest.resolve(metadata(now.value, { expiresIn: 20 * 86400000, renewIn: 10000 }))
    await Promise.all([staleRenewal, check])

    assert.deepEqual(calls, [
      { principalId: 7, recentUserActivity: false },
      { principalId: 7, recentUserActivity: true },
      { principalId: 8, recentUserActivity: false },
    ])
    assert.deepEqual(broadcasts, [])
    assert.deepEqual(guards, [true])
  })

  test(`${app.name} logout checks the cookie after an old renewal resolves`, async () => {
    const source = (await readSource(app.utility)).replace(/^import .*\n/m, '')
    const { [app.factory]: createCoordinator } = await importSource(source)
    const oldRequest = deferred()
    const now = { value: Date.now() }
    const state = { principalId: 7, sessionRevision: 1, authenticated: true, blocked: false }
    const calls = []
    const guards = []
    const coordinator = createCoordinator({
      getSnapshot: () => ({ ...state }),
      renew: (principalId, recentUserActivity) => {
        calls.push({ principalId, recentUserActivity })
        if (calls.length === 2) return oldRequest.promise
        if (calls.length === 3) return Promise.reject({ response: { status: 401 } })
        return Promise.resolve(metadata(now.value))
      },
      withTransitionLock: operation => operation(),
      revalidate: async () => { guards.push(true) },
      broadcastRenewed: () => {},
      canInteract: () => true,
      now: () => now.value,
      setTimer: () => 1,
      clearTimer: () => {},
    })

    await coordinator.start()
    const staleRenewal = coordinator.noteUserActivity()
    const check = coordinator.checkAfterSessionSignal()
    oldRequest.resolve(metadata(now.value, { expiresIn: 20 * 86400000, renewIn: 10000 }))
    await Promise.all([staleRenewal, check])

    assert.deepEqual(calls, [
      { principalId: 7, recentUserActivity: false },
      { principalId: 7, recentUserActivity: true },
      { principalId: 7, recentUserActivity: false },
    ])
    assert.deepEqual(guards, [true])
  })

  test(`${app.name} startup and wake events read metadata only; trusted input may renew`, async () => {
    const utilitySource = (await readSource(app.utility)).replace(/^import .*\n/m, '')
    const { [app.factory]: createCoordinator } = await importSource(utilitySource)
    const eventListeners = new Map()
    const requests = []
    const auth = {
      [app.sessionKey]: { id: 7 },
      sessionRevision: 3,
      isAuthenticated: true,
      pendingPrincipalChange: false,
      principalCheckInProgress: false,
      handlePrincipalContextChanged() { throw new Error('same-principal metadata must not invoke a guard') },
      revalidateFromAnotherTab() { throw new Error('authenticated account must not use guest revalidation') },
    }
    const listeners = new Map()
    const baseNow = Date.now()
    const fakeDocument = {
      visibilityState: 'visible',
      hasFocus: () => true,
      addEventListener: (name, callback) => eventListeners.set(`document:${name}`, callback),
    }
    const fakeWindow = {
      addEventListener: (name, callback) => eventListeners.set(`window:${name}`, callback),
    }
    const context = vm.createContext({
      exports: {},
      document: fakeDocument,
      window: fakeWindow,
      defineNuxtPlugin: callback => callback,
      useAuthStore: () => auth,
      useCustomerAuthStore: () => auth,
      useRoute: () => ({ path: '/' }),
      navigateTo: async () => {},
      useApi: () => async (path, request) => {
        requests.push({ path, body: request.body })
        const now = Date.now()
        return metadata(now, request.body.recent_user_activity
          ? { expiresIn: baseNow + 2 * 86400000 - now, renewIn: 60 * 60 * 1000 }
          : { expiresIn: baseNow + 86400000 - now, renewIn: -1000 })
      },
      createCustomerSessionRenewalCoordinator: options => createCoordinator({ ...options, setTimer: () => 1, clearTimer: () => {} }),
      createAdminSessionRenewalCoordinator: options => createCoordinator({ ...options, setTimer: () => 1, clearTimer: () => {} }),
      runSessionTransition: (_app, operation) => operation(),
      clearCustomerSessionAccessLease() {},
      clearAdminSessionAccessLease() {},
      getCustomerSessionAccessLease: () => null,
      getAdminSessionAccessLease: () => null,
      getSharedCustomerSessionRenewalMetadata: () => null,
      getSharedAdminSessionRenewalMetadata: () => null,
      getCustomerSessionClockNow: () => Date.now(),
      getAdminSessionClockNow: () => Date.now(),
      recordTrustedSessionActivity() {},
      broadcastCustomerSessionRenewed() {},
      broadcastBackofficeSessionRenewed() {},
      listenForCustomerSessionChanges: listener => { listeners.set(app.name, listener); return () => {} },
      listenForBackofficeSessionChanges: listener => { listeners.set(app.name, listener); return () => {} },
      watch: (getter, callback) => callback(getter()),
    })
    vm.runInContext(ts.transpileModule((await readSource(app.plugin))
      .replace(/^import .*\n/gm, ''), { compilerOptions: { module: ts.ModuleKind.None } }).outputText, context)
    const plugin = context.exports.default
    plugin({ runWithContext: operation => operation() })
    const flush = () => new Promise(resolve => setTimeout(resolve, 0))
    await flush()
    assert.equal(requests.length, 1)
    assert.equal(requests[0].path, app.path)
    assert.equal(requests[0].body.recent_user_activity, false)

    eventListeners.get('window:focus')({ isTrusted: true })
    await flush()
    eventListeners.get('document:visibilitychange')({ isTrusted: true })
    await flush()
    eventListeners.get('window:online')()
    await flush()
    assert.deepEqual(requests.slice(1).map(request => request.body.recent_user_activity), [false, false, false])

    eventListeners.get('document:pointerdown')({ isTrusted: true })
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(requests.at(-1).body.recent_user_activity, true)

    let finishBusinessRequest
    const revisionAtRequestStart = auth.sessionRevision
    const businessRequest = new Promise(resolve => { finishBusinessRequest = resolve })
      .then(value => {
        if (auth.sessionRevision !== revisionAtRequestStart) throw new Error('same-principal signal invalidated the request')
        return value
      })
    listeners.get(app.name)(app.changedSignal)
    await flush()
    assert.equal(requests.at(-1).body.recent_user_activity, false)
    finishBusinessRequest('saved')
    assert.equal(await businessRequest, 'saved')
    assert.equal(auth.sessionRevision, revisionAtRequestStart)
  })
}
