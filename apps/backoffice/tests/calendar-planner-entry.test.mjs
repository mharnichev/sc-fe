import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import ts from 'typescript-test-api'
import test from 'node:test'

const source = await readFile(new URL('../pages/bookings.vue', import.meta.url), 'utf8')
const planner = source.match(/const showAvailability = [\s\S]*?(?=const openDayAvailability)/)?.[0]
assert.ok(planner)

function fixture(admin, selectable, pending = false) {
  const calls = []
  const context = {
    modal: { open(...args) { calls.push(args) } },
    actionOpen: { value: pending },
    isAdmin: { value: admin },
    canSelectSlots: { value: selectable },
    masterOptions: { value: [{ id: 7 }] },
    selectedMasterId: { value: selectable ? 7 : null },
    plannerContext: new AbortController(),
    handleCalendarSaved() {},
  }
  vm.runInNewContext(`${ts.transpileModule(planner, { compilerOptions: { target: ts.ScriptTarget.ESNext } }).outputText}\nopenAvailabilityPlanner()`, context)
  return { ...context, calls }
}

test('planner opens an empty draft for admin and bound master without a write', () => {
  for (const [admin, selectable] of [[true, false], [false, true]]) {
    const state = fixture(admin, selectable)
    assert.equal(state.calls.length, 1)
    const [key, props, options] = state.calls[0]
    assert.equal(key, 'schedule.availability')
    assert.equal(props.admin, admin)
    assert.equal(props.initialMasterId, state.selectedMasterId.value)
    assert.equal(options.signal, state.plannerContext.signal)
    assert.equal(options.onProgress, state.handleCalendarSaved)
    for (const key of ['initialDate', 'initialStartTime', 'initialEndTime']) assert.equal(props[key], undefined)
  }
})

test('pending action and an unbound master cannot open or replace planner context', () => {
  for (const args of [[true, true, true], [false, true, true], [false, false, false]]) {
    const state = fixture(...args)
    assert.equal(state.calls.length, 0)
    assert.equal(state.actionOpen.value, args[2])
    assert.equal(state.plannerContext.signal.aborted, false)
  }
  assert.doesNotMatch(planner, /api\.|fetch\(/)
  assert.match(source, /watch\(\(\) => \[auth\.sessionRevision, auth\.user\?\.id, selectedMasterId\.value\],[\s\S]*?plannerContext\.abort\(\)[\s\S]*?flush: 'sync'/)
})
