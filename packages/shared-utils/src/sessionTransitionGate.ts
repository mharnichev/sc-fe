export type SessionCheck<T = unknown> = (externalChange: boolean) => Promise<T>

type SessionTransition = <T>(transition: () => Promise<T>) => Promise<T>

export const COOKIE_SESSION_TRANSITION_LOCK = 'soulcuts:cookie-session-transition:v1'

export class SessionTransitionLockUnavailableError extends Error {
  constructor() {
    super('Цей браузер не підтримує безпечне керування сесіями. Оновіть його або спробуйте підтримуваний браузер.')
    this.name = 'SessionTransitionLockUnavailableError'
  }
}

export class SessionTransitionLockTimeoutError extends Error {
  constructor() {
    super('Інша вкладка ще змінює сесію. Дочекайтеся завершення й повторіть спробу.')
    this.name = 'SessionTransitionLockTimeoutError'
  }
}

export class SessionPrincipalContextChangedError extends Error {
  constructor() {
    super('Сеанс змінився під час підготовки запиту. Повторіть дію.')
    this.name = 'SessionPrincipalContextChangedError'
  }
}

interface DeferredSessionCheck {
  externalChange: boolean
  run: SessionCheck
  owner: object
  promise: Promise<unknown>
  resolve: (value: unknown) => void
  reject: (reason?: unknown) => void
}

interface SessionTransitionGate {
  pendingTransitions: number
  transitionTail: Promise<void>
  checks: Set<Promise<unknown>>
  revalidationTransitions: Set<SessionTransition>
  deferredCheck: DeferredSessionCheck | null
}

const gates = new WeakMap<object, SessionTransitionGate>()

const getGate = (owner: object) => {
  let gate = gates.get(owner)
  if (!gate) {
    gate = { pendingTransitions: 0, transitionTail: Promise.resolve(), checks: new Set(), revalidationTransitions: new Set(), deferredCheck: null }
    gates.set(owner, gate)
  }
  return gate
}

const trackCheck = <T>(gate: SessionTransitionGate, check: Promise<T>, onSettled: () => void = () => {}) => {
  let tracked: Promise<T>
  const cleanup = () => {
    gate.checks.delete(tracked)
    onSettled()
    if (gate.pendingTransitions === 0 && gate.deferredCheck) flushDeferredCheck(gate)
  }

  tracked = check.then(
    value => { cleanup(); return value },
    error => { cleanup(); throw error },
  )
  gate.checks.add(tracked)
  return tracked
}

const flushDeferredCheck = (gate: SessionTransitionGate) => {
  const pending = gate.deferredCheck
  if (!pending || gate.pendingTransitions > 0) return

  gate.deferredCheck = null
  queueMicrotask(() => {
    if (gate.pendingTransitions > 0) {
      gate.deferredCheck = pending
      return
    }

    const check = runSessionCheck(gate, pending.owner, pending.externalChange, pending.run)
    void check.then(pending.resolve, pending.reject)
  })
}

const requestSessionTransitionLock = async <T>(transition: () => Promise<T>) => {
  const lockManager = typeof navigator === 'undefined' ? undefined : navigator.locks
  if (!lockManager || typeof lockManager.request !== 'function' || typeof AbortController !== 'function') {
    throw new SessionTransitionLockUnavailableError()
  }

  const controller = new AbortController()
  let acquired = false
  const timeout = setTimeout(() => {
    if (!acquired) controller.abort()
  }, 15_000)

  try {
    return await lockManager.request(COOKIE_SESSION_TRANSITION_LOCK, { mode: 'exclusive', signal: controller.signal }, async () => {
      acquired = true
      clearTimeout(timeout)
      return transition()
    })
  }
  catch (error) {
    if (!acquired && controller.signal.aborted) throw new SessionTransitionLockTimeoutError()
    if (!acquired) throw new SessionTransitionLockUnavailableError()
    throw error
  }
  finally {
    clearTimeout(timeout)
  }
}

const beginSessionTransition = <T>(owner: object, transition: () => Promise<T>) => {
  const gate = getGate(owner)
  const previousTransition = gate.transitionTail
  const previousChecks = [...gate.checks]
  gate.pendingTransitions++

  const task = Promise.all([
    previousTransition.catch(() => {}),
    ...previousChecks.map(check => check.catch(() => {})),
  ]).then(() => requestSessionTransitionLock(transition))
  gate.transitionTail = task.then(() => {}, () => {})
  return { gate, task }
}

const finishSessionTransition = (gate: SessionTransitionGate) => {
  gate.pendingTransitions--
  if (gate.pendingTransitions === 0) flushDeferredCheck(gate)
}

export const runSessionTransition = async <T>(owner: object, transition: () => Promise<T>) => {
  const { gate, task } = beginSessionTransition(owner, transition)
  try {
    return await task
  }
  finally {
    finishSessionTransition(gate)
  }
}

export const runSessionTransitionWithContinuation = async <T>(owner: object, transition: () => Promise<T>, continuation: (result: T) => Promise<void>) => {
  const { gate, task } = beginSessionTransition(owner, transition)
  try {
    const result = await task
    await continuation(result)
    return result
  }
  finally {
    finishSessionTransition(gate)
  }
}

export const runSessionRevalidationTransition = async <T>(owner: object, transition: () => Promise<T>) => {
  const gate = getGate(owner)
  gate.pendingTransitions++

  try {
    // Revalidation may itself be one of the checks a queued transition awaits.
    // The browser lock orders this renewal against transitions that already hold it.
    return await requestSessionTransitionLock(transition)
  }
  finally {
    gate.pendingTransitions--
    if (gate.pendingTransitions === 0) flushDeferredCheck(gate)
  }
}

const runSessionCheck = <T>(gate: SessionTransitionGate, owner: object, externalChange: boolean, run: SessionCheck<T>) => {
  const transition: SessionTransition = operation => runSessionRevalidationTransition(owner, operation)
  gate.revalidationTransitions.add(transition)
  let check: Promise<T>
  try {
    check = Promise.resolve(run(externalChange))
  }
  catch (error) {
    check = Promise.reject(error)
  }
  return trackCheck(gate, check, () => gate.revalidationTransitions.delete(transition))
}

export const getSessionRevalidationTransition = (owner: object) => {
  const transitions = gates.get(owner)?.revalidationTransitions
  return transitions ? [...transitions].at(-1) ?? null : null
}

export const runSessionBootstrap = <T>(_owner: object, bootstrap: () => Promise<T>) => bootstrap()

export const runSessionRevalidation = <T>(owner: object, externalChange: boolean, run: SessionCheck<T>) => {
  const gate = getGate(owner)
  if (gate.pendingTransitions === 0) return runSessionCheck(gate, owner, externalChange, run)

  if (gate.deferredCheck) {
    gate.deferredCheck.externalChange ||= externalChange
    return gate.deferredCheck.promise as Promise<T>
  }

  let resolve!: (value: unknown) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<unknown>((accept, fail) => { resolve = accept; reject = fail })
  gate.deferredCheck = { externalChange, run, owner, promise, resolve, reject }
  return promise as Promise<T>
}
