import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript-test-api'

const source = await readFile(new URL('../utils/dashboardSchedule.ts', import.meta.url), 'utf8')
const js = ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 })
const { scheduleMinutes } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)
const span = (start, end) => ({ start: start * 60000, end: end * 60000 })

test('overlapping openings, blocks and visits are counted once within working hours', () => {
  assert.deepEqual(scheduleMinutes(
    span(0, 480), [span(-60, 180), span(120, 240), span(300, 510)],
    [span(180, 260), span(210, 330)], [span(60, 140), span(90, 210), span(450, 600)],
  ), { openMinutes: 420, blockedMinutes: 90, bookedMinutes: 150, freeMinutes: 180 })
})

test('closed days and time outside published windows are never shown as free', () => {
  assert.equal(scheduleMinutes(span(0, 480), [], [], []).freeMinutes, 0)
  assert.equal(scheduleMinutes(span(0, 480), [span(60, 120)], [span(120, 180)], [span(0, 60)]).freeMinutes, 60)
})
