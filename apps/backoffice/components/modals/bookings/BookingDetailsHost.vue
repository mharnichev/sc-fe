<script setup lang="ts">
import type { Booking, BookingPricingPayload, BookingSchedulePayload, BookingStatus, Master, PaginatedResponse, Promotion, Service } from '~/composables/useBackofficeApi'
import type { BookingDetailsInput, ModalEvents } from '../../../utils/modal-registry'
import BookingDetailsModal from './BookingDetailsModal.vue'

const props = defineProps<BookingDetailsInput & { modelValue: boolean }>()
const emit = defineEmits<ModalEvents<'booking.details'>>()
const selected = ref<Booking | null>(null)
const api = useBackofficeApi()
const toastNotification = useBaseToastNotification()
const { statuses, redirectedFromMasterId, normalizeItems } = useBookingFormatting()
const { data: dashboardMasters } = useNuxtData<PaginatedResponse<Master>>('admin-dashboard-master-options')
const calendarMasters = ref<Master[]>([])
const masters = computed(() => props.readOnly ? normalizeItems<Master>(dashboardMasters.value) : calendarMasters.value)
const services = ref<Service[]>([])
const promotions = ref<Promotion[]>([])
const access = useBackofficeAccess(masters)
const isAdmin = computed(() => !props.personal && access.isAdmin.value)
const optionsReady = ref(false)
const canManageCalendarBooking = (booking: Booking) =>
  !props.readOnly && optionsReady.value && (props.personal || access.canManageBooking(booking.master_id, redirectedFromMasterId(booking)))

const { data: cachedMasters } = useNuxtData<Master[] | PaginatedResponse<Master>>('booking-calendar-master-options')
const { data: cachedServices } = useNuxtData<Service[]>(props.personal ? 'my-booking-service-options' : 'booking-calendar-service-options')
const { data: cachedPromotions } = useNuxtData<PaginatedResponse<Promotion>>('booking-calendar-active-promotions')

async function loadOptions() {
  if (props.readOnly) return
  try {
    const [team, catalog, offers] = await Promise.all([
      props.personal ? [] : cachedMasters.value ?? (isAdmin.value ? api.adminGetMasters(1, 200) : api.getPublicMasters()),
      cachedServices.value ?? api.getServices(),
      isAdmin.value ? cachedPromotions.value ?? api.adminGetPromotions(1, 100, { is_active: true }) : null,
    ])
    calendarMasters.value = normalizeItems(team)
    services.value = normalizeItems(catalog)
    promotions.value = normalizeItems(offers)
    optionsReady.value = true
  } catch {
    if (props.modelValue) toastNotification.error('Не вдалося завантажити дані для редагування. Запис доступний лише для перегляду.')
  }
}

void loadOptions()
const refreshLists = () => refreshNuxtData(['booking-calendar-data', 'my-bookings'])
const allowedStatusActions = (booking: Booking | null) =>
  !booking || booking.status === 'completed' || !canManageCalendarBooking(booking)
    ? []
    : statuses.filter(status => status !== booking.status)

const pendingStatus = ref<BookingStatus | ''>('')
const pendingSchedule = ref(false)
const pendingPricing = ref(false)
const pendingDelete = ref(false)
const reconciliation = useBookingReconciliation(selected, {
  initialBookingId: props.bookingId,
  load: id => isAdmin.value ? api.adminGetBooking(id) : api.getMyBooking(id),
  onUpdated: updated => emit('progress', { updated }),
  onDeleted(deleted) {
    if (!selected.value) toastNotification.error('Цей запис більше недоступний.')
    emit('progress', { deleted })
    emit('update:modelValue', false)
  },
})
const { busy: bookingBusy, checking: bookingChecking, needsRefresh: bookingNeedsRefresh, notice: bookingNotice, error: bookingError } = reconciliation

const updateStatus = async (status: BookingStatus) => {
  if (!selected.value || !canManageCalendarBooking(selected.value) || selected.value.status === 'completed' || bookingBusy.value) return
  pendingStatus.value = status
  try {
    if (await reconciliation.mutate(booking => isAdmin.value ? api.adminUpdateBookingStatus(booking.id, status) : api.updateMyBookingStatus(booking.id, status), 'Не вдалося оновити статус запису. Спробуйте ще раз.')) {
      toastNotification.success('Статус бронювання оновлено.')
      await refreshLists()
    }
  } finally { pendingStatus.value = '' }
}

const updateSchedule = async (payload: BookingSchedulePayload) => {
  if (!selected.value || !canManageCalendarBooking(selected.value) || bookingBusy.value || selected.value.status === 'completed') return
  pendingSchedule.value = true
  try {
    if (await reconciliation.mutate(booking => isAdmin.value ? api.adminUpdateBookingSchedule(booking.id, payload) : api.updateMyBookingSchedule(booking.id, payload), 'Не вдалося зберегти зміни. Перевірте дані та спробуйте ще раз.')) {
      toastNotification.success('Час та послуги бронювання оновлено.')
      await refreshLists()
    }
  } finally { pendingSchedule.value = false }
}

const updatePricing = async (payload: BookingPricingPayload) => {
  if (!selected.value || !canManageCalendarBooking(selected.value) || bookingBusy.value || (!isAdmin.value && selected.value.status === 'completed')) return
  pendingPricing.value = true
  try {
    if (await reconciliation.mutate(booking => isAdmin.value ? api.adminUpdateBookingPricing(booking.id, payload) : api.updateMyBookingPricing(booking.id, payload), 'Не вдалося зберегти зміни. Перевірте дані та спробуйте ще раз.')) {
      toastNotification.success(props.personal ? 'Ціну бронювання оновлено.' : 'Ціни та акцію бронювання оновлено.')
      await refreshLists()
    }
  } finally { pendingPricing.value = false }
}

const deleteSelectedBooking = async () => {
  if (!selected.value || bookingBusy.value || !canManageCalendarBooking(selected.value)) return false
  pendingDelete.value = true
  try {
    if (await reconciliation.mutate(async booking => { if (isAdmin.value) await api.adminDeleteBooking(booking.id); else await api.deleteMyBooking(booking.id) }, 'Не вдалося видалити запис. Спробуйте ще раз.', true)) {
      toastNotification.success('Бронювання видалено.')
      await refreshLists()
      return true
    }
    return false
  } finally { pendingDelete.value = false }
}
</script>

<template>
  <BookingDetailsModal
    :model-value="modelValue"
    @after-leave="emit('after-leave')"
    :busy="bookingBusy"
    :checking="bookingChecking"
    :needs-refresh="bookingNeedsRefresh"
    :notice="bookingNotice"
    :action-error="bookingError"
    @refresh="reconciliation.refreshSelected"
    :booking="selected"
    :allowed-statuses="allowedStatusActions(selected)"
    :pending-status="pendingStatus"
    :pending-schedule="pendingSchedule"
    :pending-pricing="pendingPricing"
    :pending-delete="pendingDelete"
    :can-edit="Boolean(selected && selected.status !== 'completed' && canManageCalendarBooking(selected))"
    :can-edit-pricing="Boolean(selected && canManageCalendarBooking(selected) && (!personal || selected.status !== 'completed'))"
    :can-delete="Boolean(selected && canManageCalendarBooking(selected))"
    :masters="masters"
    :services="services"
    :promotions="promotions"
    @close="emit('update:modelValue', false)"
    @update-status="updateStatus"
    @update-schedule="updateSchedule"
    @update-pricing="updatePricing"
    :on-delete-booking="deleteSelectedBooking"
  />
</template>
