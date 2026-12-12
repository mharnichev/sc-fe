import type { Booking } from '~/composables/useBackofficeApi'

export function useBookingListModal(options: {
  personal?: boolean
  replaceBooking: (booking: Booking) => void
  removeBooking: (id: number) => void
  refresh: () => Promise<unknown>
}) {
  const modal = useModal()
  let lastChecked = Date.now()
  useBookingResume(() => {
    if (Date.now() - lastChecked < 30_000 || modal.stack.some(entry => entry.key === 'booking.details')) return
    lastChecked = Date.now()
    void options.refresh().catch(() => {})
  })

  return (bookingId: number) => modal.open('booking.details', { bookingId, personal: options.personal }, {
    onProgress(change) {
      lastChecked = Date.now()
      if ('updated' in change) options.replaceBooking(change.updated)
      else options.removeBooking(change.deleted)
    },
  })
}
