import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const hostSource = await readFile(new URL('../components/modals/bookings/BookingDetailsHost.vue', import.meta.url), 'utf8')
const modalSource = await readFile(new URL('../components/modals/bookings/BookingDetailsModal.vue', import.meta.url), 'utf8')
const bookingsPageSource = await readFile(new URL('../pages/bookings.vue', import.meta.url), 'utf8')
const apiSource = await readFile(new URL('../composables/useBackofficeApi.ts', import.meta.url), 'utf8')

test('booking details permit owned active prices and keep promotions admin-only', () => {
  assert.match(modalSource, /canManageCurrentBooking\.value && \(isAdmin\.value \|\| props\.booking\.status !== 'completed'\)/)
  assert.match(modalSource, /<details v-if="isAdmin && \(hasPromotion \|\| promotions\?\.length\)"/)
  assert.match(modalSource, /v-if="canEditBookingPricing && !editingPrice && !serviceEditing"/)
  assert.match(modalSource, /v-for="service in resolvedServices"/)
  assert.match(modalSource, /editingPrice\.service_id === Number\(service\.id\)/)
  assert.match(modalSource, /v-model\.number="editingPrice\.price_amount"/)
  assert.match(modalSource, /\.\.\.\(props\.promotions \|\| \[\]\)\.map\(promotion =>/)
  assert.match(modalSource, /label: 'Без акції'/)
  assert.match(modalSource, /promotion\.discount_percent}%/)
  assert.match(modalSource, /\.\.\.\(isAdmin\.value \? \{ promotion_code:/)
})

test('booking details submit per-booking prices and the selected promotion code', () => {
  assert.match(modalSource, /emit\('updatePricing', \{/)
  assert.match(modalSource, /service_id: item\.service_id/)
  assert.match(modalSource, /price_amount: Number\(item\.price_amount\)/)
  assert.match(modalSource, /promotion_code: pricingForm\.promotion_code \|\| null/)
  assert.match(modalSource, /Щоб прибрати застосовану знижку, виберіть «Без акції»/)
  assert.doesNotMatch(modalSource, /Знижка, грн/)
})

test('bookings page loads active promotions and saves pricing through the backoffice API', () => {
  assert.match(bookingsPageSource, /modal\.open\('booking\.calendarAction',[\s\S]*promotions: activePromotions/)
  assert.match(hostSource, /:can-edit-pricing="Boolean\(selected && canManageCalendarBooking\(selected\) && \(!personal \|\| selected.status !== 'completed'\)\)"/)
  assert.match(hostSource, /@update-pricing="updatePricing"/)
  assert.match(hostSource, /api\.adminUpdateBookingPricing\(booking\.id, payload\)/)
  assert.match(apiSource, /interface BookingPricingPayload/)
  assert.match(apiSource, /service_prices: BookingServicePricePayload\[\]/)
  assert.match(apiSource, /promotion_code\?: string \| null/)
  assert.match(apiSource, /adminUpdateBookingPricing/)
})
