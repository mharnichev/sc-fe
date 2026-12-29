import { defineAsyncComponent } from 'vue'

const panel = defineAsyncComponent(() => import('~/components/ui/BaseModal.vue'))

export const scopedModalRegistry = {
  waitlist: panel,
  recruitment: panel,
  masterReviews: panel,
  ratingReviews: panel,
  googleReviews: panel,
  discountBooking: panel,
  support: panel,
  customerActivity: defineAsyncComponent(() => import('~/components/customer-activity/CustomerActivityModal.vue')),
  reviewRequest: defineAsyncComponent(() => import('~/components/reviews/ReviewRequestModal.vue')),
  bookingDrawer: defineAsyncComponent(() => import('~/components/modals/booking/BookingDrawerModal.vue')),
  bookingDate: defineAsyncComponent(() => import('~/components/modals/booking/BookingDateModal.vue')),
} as const
