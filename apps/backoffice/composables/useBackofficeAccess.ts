import type { Master } from '~/composables/useBackofficeApi'

export const bookingBelongsToMaster = (
  linkedMasterId?: number | null,
  bookingMasterId?: number | null,
  sourceMasterId?: number | null,
) => {
  if (linkedMasterId == null) return false
  return bookingMasterId === linkedMasterId || sourceMasterId === linkedMasterId
}

export const useBackofficeAccess = (masters?: Ref<Master[]>) => {
  const auth = useAuthStore()

  const isAdmin = computed(() => Boolean(auth.user?.is_superuser || auth.user?.role === 'admin'))
  const canReviewMasterRegistrations = computed(() => {
    const user = auth.user
    return Boolean(user?.is_active && user.master_id == null && user.role !== 'barber' && user.role !== 'master')
  })
  const canSendMessagingCampaigns = computed(() => isAdmin.value)
  const canCreateMessagingDrafts = computed(() => isAdmin.value)
  const canViewMessagingAnalytics = computed(() => isAdmin.value)

  const linkedMaster = computed(() => {
    if (!auth.user || !masters?.value.length) return null
    return masters.value.find(master => master.admin_user_id === auth.user?.id || master.id === auth.user?.master_id) || null
  })

  const isBarber = computed(() => Boolean((linkedMaster.value || auth.user?.master_id || auth.user?.role === 'barber' || auth.user?.role === 'master') && !isAdmin.value))

  const roleLabel = computed(() => {
    if (isAdmin.value) return 'Адміністратор'
    if (isBarber.value) return 'Майстер'
    return 'Користувач backoffice'
  })

  const canManageBooking = (masterId?: number | null, sourceMasterId?: number | null) =>
    isAdmin.value || bookingBelongsToMaster(linkedMaster.value?.id ?? auth.user?.master_id, masterId, sourceMasterId)

  return {
    isAdmin,
    canReviewMasterRegistrations,
    isBarber,
    canSendMessagingCampaigns,
    canCreateMessagingDrafts,
    canViewMessagingAnalytics,
    linkedMaster,
    roleLabel,
    canManageBooking,
  }
}
