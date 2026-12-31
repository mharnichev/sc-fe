import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const source = await readFile(new URL('../components/modals/bookings/BookingCalendarActionModal.vue', import.meta.url), 'utf8')
const body = source.slice(source.indexOf('const createManualBooking ='), source.indexOf('\nconst submit ='))
const executable = body.replace('const createManualBooking =', 'return').replace(/: number\[\]|: string/g, '').replace(': ManualBookingPayload', '').replace('serviceIds[0]!', 'serviceIds[0]')
const create = (api, admin = true) => new Function('api', 'isAdmin', 'masterId', 'form', 'normalizePhone', executable)(
  api, { value: admin }, 7,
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

test('barber creates one manual booking through the self endpoint', async () => {
  const calls = []
  const booking = { id: 12 }
  const submit = create({
    createMyManualBooking: async body => { calls.push(body); return booking },
    adminCreateBooking: () => assert.fail('Barber must use the self endpoint'),
    createPublicBooking: () => assert.fail('Barber must not use the public endpoint'),
  }, false)
  assert.equal(await submit('2027-01-02T10:00:00Z', '2027-01-02T11:00:00Z', [1, 2]), booking)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].master_id, 7)
  assert.deepEqual(calls[0].service_ids, [1, 2])
  assert.equal(calls[0].promotion_code, null)
  assert.equal(calls[0].status, 'confirmed')
})
