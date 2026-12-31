import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const source = await readFile(new URL('../components/modals/bookings/BookingCalendarActionModal.vue', import.meta.url), 'utf8')
const body = source.slice(source.indexOf('const createManualBooking ='), source.indexOf('\nconst submit ='))
const executable = body.replace('const createManualBooking =', 'return').replace(/: number\[\]|: string/g, '').replace(': ManualBookingPayload', '').replace('serviceIds[0]!', 'serviceIds[0]')
const create = api => new Function('api', 'isAdmin', 'masterId', 'form', 'normalizePhone', executable)(
  api, { value: true }, 7,
  { customer_name: 'Test', customer_phone: '+380501234567', note: '', promotion_code: null },
  value => value,
)

for (const status of [404, 405, 409]) {
  test(`admin failure ${status} never creates a public booking or retries`, async () => {
    let calls = 0
    const failure = { response: { status } }
    const submit = create({
      adminCreateBooking: async () => { calls++; throw failure },
      createPublicBooking: () => assert.fail('Public fallback must never run'),
    })
    await assert.rejects(submit('2027-01-02T10:00:00Z', '2027-01-02T11:00:00Z', [1]), error => error === failure)
    assert.equal(calls, 1)
  })
}
