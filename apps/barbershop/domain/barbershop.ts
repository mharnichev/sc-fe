import { withBookingTimeout } from '~/utils/bookingTimeout'
import type { AvailableSlotDto, BookingDto, BrandDto, GoogleBusinessReviewsResponseDto, PageDto, PaginatedResponse } from '@shared-types'
import type { PublicMasterDto, PublicServiceCatalogItemDto, PublicServiceDto, PublicServicePromotionDto } from '~/utils/seoRoutes'
import type { BookingFunnelEventPayload } from '~/utils/bookingFunnel'
import type { EditorialSeoTargetType, PublicEditorialSeoOverrideDto, PublicLocalLocationDto } from '~/utils/localEditorial'

interface PublicBrandDto {
  id: number
  name: string
  slug: string
  description: string | null
  logo_url?: string | null
  website?: string | null
  status?: string
}

export interface PublicBookingPayload {
  offer_token?: string | null
  master_id: number
  expected_total_amount?: number
  service_id: number
  service_ids?: number[]
  duration_minutes?: number
  customer_name: string
  customer_phone: string
  sms_consent?: boolean
  customer_email?: string | null
  customer_comment?: string | null
  promotion_code?: string | null
  start_at: string
  funnel_session_id: string
  recovery_source?: 'alternative'
  recovery_search_context_id?: string
  recovery_offer_id?: string
}

export interface CampaignOfferContextDto {
  master_id: number
  service_ids: number[]
  discount_percent: number
  name_uk: string
  name_en: string
  starts_at: string
  expires_at: string
  entitlement: 'available' | 'reserved' | 'consumed' | 'unavailable'
}

export interface PublicBookingResult {
  booking: BookingDto
  browserSessionCreated: boolean
}

export interface RepeatBookingMasterContextDto {
  id: number | null
  name: string | null
  available: boolean
}

export interface RepeatBookingServiceContextDto {
  id: number
  name: string
  available: boolean
}

export interface RepeatBookingContextDto {
  preferred_master: RepeatBookingMasterContextDto
  services: RepeatBookingServiceContextDto[]
  can_prefill: boolean
  fallback_required: boolean
  expires_at: string
}

export interface RepeatBookingStartResponseDto {
  status: 'started'
  context: RepeatBookingContextDto
}

export interface BookingFunnelEventReceipt {
  event_id: string
  status: 'recorded' | 'duplicate' | 'unavailable'
}

export interface BookingAlternativeMasterDto {
  id: number
  name: string
  photo_url: string | null
  avatar_url: string | null
  role: string | null
  rating_summary: number | null
}

export interface BookingAlternativeSlotDto {
  master: BookingAlternativeMasterDto
  start_at: string
  end_at: string
  date: string
  duration_minutes: number
  service_ids: number[]
  price: string | number
  recommended: boolean
  offer_id: string
}

export interface BookingAlternativesResponseDto {
  next_offset?: number | null
  total_count?: number
  search_context_id: string
  same_master: BookingAlternativeSlotDto[]
  other_masters: BookingAlternativeSlotDto[]
}

export interface BookingAlternativesPayload {
  offset?: number
  page_size?: number
  master_id: number
  service_ids: number[]
  desired_date: string
  duration_minutes: number
  another_master_acceptable: boolean
  funnel_session_id?: string
}

export interface PublicWaitlistPayload {
  customer_name: string
  customer_phone: string
  service_ids: number[]
  preferred_master_id: number | null
  desired_date: string
  acceptable_date_from?: string
  acceptable_date_to?: string
  duration_minutes: number
  notification_consent: true
}

export interface PublicWaitlistResponseDto {
  public_id: string
  status: 'active' | 'offered' | 'booked' | 'expired' | 'cancelled'
  expires_at: string
  cancel_token: string
}

export interface BookingRecoveryEventPayload {
  event_id: string
  anonymous_session_id: string
  event_type: 'alternative_slot_selected' | 'waitlist_opened' | 'alternative_slot_viewed'
  search_context_id?: string
  offer_id?: string
  master_id?: number
  service_id?: number
}

export interface WaitlistOfferClaimResponseDto {
  public_id: string
  start_at: string
  end_at: string
}

export interface CustomerActivityBookingDto {
  public_id: string
  master_name: string
  service_names: string[]
  start_at: string
  end_at: string
  status: 'confirmed'
}

export interface CustomerActivityWaitlistDto {
  public_id: string
  master_name?: string | null
  service_names: string[]
  desired_date: string
  preferred_time_from?: string | null
  preferred_time_to?: string | null
  status: 'active' | 'offered'
  expires_at?: string | null
  offered_start_at?: string | null
  offered_end_at?: string | null
  offer_expires_at?: string | null
}

export interface CustomerActivityResponseDto {
  bookings: CustomerActivityBookingDto[]
  waitlist: CustomerActivityWaitlistDto[]
}

export interface MasterRatingSummaryDto {
  master_id: number
  average_rating: number | null
  approved_review_count: number
}

type RawMasterRatingSummaryDto = MasterRatingSummaryDto & {
  pending_review_count?: number
  rating_distribution?: Record<number, number>
}

export interface PublicMasterReviewDto {
  id: number
  rating: number
  comment: string | null
  author_name: string
  published_at: string
}

export interface PublicMasterReviewsResponseDto {
  items: PublicMasterReviewDto[]
  total: number
  page: number
  page_size: number
}

export interface PublicReviewRequestDto {
  state: 'available' | 'submitted'
  master_id: number
  master_name: string
  master_photo_url: string | null
  visit_date: string
  service_names: string[]
  expires_at: string
}

export interface SubmitPublicReviewPayload {
  token: string
  rating: number
  comment?: string | null
}

export interface SubmitPublicReviewResponseDto {
  status: 'pending'
  submitted_at: string
}

const publicPromotion = (promotion?: PublicServicePromotionDto | null): PublicServicePromotionDto | null => promotion
  ? {
      id: promotion.id,
      code: promotion.code,
      name_uk: promotion.name_uk,
      name_en: promotion.name_en,
      discount_percent: promotion.discount_percent,
      discount_amount: promotion.discount_amount,
      promotional_price: promotion.promotional_price,
      application_mode: promotion.application_mode,
      eligibility_type: promotion.eligibility_type,
      conditional: promotion.conditional,
      applies_to_all_masters: promotion.applies_to_all_masters,
      master_ids: promotion.master_ids,
      applies_to_all_services: promotion.applies_to_all_services,
      base_service_ids: promotion.base_service_ids,
    }
  : null

const publicMasterService = (service: PublicServiceDto): PublicServiceDto => ({
  id: service.id,
  barber_id: service.barber_id,
  base_service_id: service.base_service_id,
  source_type: service.source_type,
  created_at: service.created_at,
  updated_at: service.updated_at,
  name: service.name,
  title_uk: service.title_uk,
  title_en: service.title_en,
  slug: service.slug,
  description: service.description,
  description_uk: service.description_uk,
  description_en: service.description_en,
  price: service.price,
  duration_minutes: service.duration_minutes,
  status: service.status,
  is_active: service.is_active,
  active_promotion: publicPromotion(service.active_promotion),
})

const publicAssetUrl = (value: PublicMasterDto['photo'] | PublicMasterDto['avatar']) =>
  typeof value === 'string' ? value : value?.file_url || null

const publicMaster = (master: PublicMasterDto): PublicMasterDto => ({
  id: master.id,
  created_at: master.created_at,
  updated_at: master.updated_at,
  name: master.name,
  full_name: master.full_name,
  last_name: master.last_name,
  first_name_uk: master.first_name_uk,
  last_name_uk: master.last_name_uk,
  first_name_en: master.first_name_en,
  last_name_en: master.last_name_en,
  full_name_uk: master.full_name_uk,
  full_name_en: master.full_name_en,
  position: master.position,
  position_uk: master.position_uk,
  position_en: master.position_en,
  title_uk: master.title_uk,
  title_en: master.title_en,
  slug: master.slug,
  title: master.title,
  description: master.description,
  description_uk: master.description_uk,
  description_en: master.description_en,
  bio: master.bio,
  bio_uk: master.bio_uk,
  bio_en: master.bio_en,
  photo_url: master.photo_url || publicAssetUrl(master.photo),
  photo_width: master.photo_width,
  avatar_url: master.avatar_url || publicAssetUrl(master.avatar),
  avatar_thumbnail_url: master.avatar_thumbnail_url,
  status: master.status,
  is_active: master.is_active,
  showOnMasterBlock: master.showOnMasterBlock,
  show_on_master_block: master.show_on_master_block,
  services: master.services?.map(publicMasterService),
})

export const useBarbershopDomain = () => {
  const api = useApi()

  const getServices = () => api<PublicServiceDto[]>('/public/services')
  const getServiceCatalog = () => api<PublicServiceCatalogItemDto[]>('/public/service-catalog')
  const getLocalLocation = (slug: string) =>
    api<PublicLocalLocationDto>(`/public/local-editorial/locations/${encodeURIComponent(slug)}`)
  const getLocalEditorialSeoOverride = (targetType: EditorialSeoTargetType, targetId: number | string) =>
    api<PublicEditorialSeoOverrideDto>(`/public/local-editorial/seo/${targetType}/${targetId}`)
  const getMasters = async () =>
    (await api<PublicMasterDto[]>('/public/masters')).map(publicMaster)
  const resolveCampaignOffer = (token: string) =>
    api<CampaignOfferContextDto>(`/public/campaign-offers/${encodeURIComponent(token)}`)
  const confirmCampaignOfferOpen = (token: string, eventId: string) =>
    api<void>(`/public/campaign-offers/${encodeURIComponent(token)}/opens`, {
      method: 'POST', body: { event_id: eventId },
    })
  const getMasterRatingSummary = async (masterId: number): Promise<MasterRatingSummaryDto> => {
    const summary = await api<RawMasterRatingSummaryDto>(`/public/reviews/masters/${masterId}/summary`)

    return {
      master_id: summary.master_id,
      average_rating: summary.average_rating,
      approved_review_count: summary.approved_review_count,
    }
  }
  const getMasterReviews = async (masterId: number, limit = 2, page = 1, withText = false) => {
    const response = await api<PublicMasterReviewsResponseDto>(`/public/reviews/masters/${masterId}`, {
      query: { page, page_size: limit, ...(withText ? { with_text: true } : {}) },
    })

    return {
      items: response.items.map(review => ({
        id: review.id,
        rating: review.rating,
        comment: review.comment,
        author_name: review.author_name,
        published_at: review.published_at,
      })),
      total: response.total,
      page: response.page,
      page_size: response.page_size,
    }
  }
  const getPages = () => api<PageDto[]>('/public/pages')
  const getReviews = () => api<GoogleBusinessReviewsResponseDto>('/public/reviews')
  const getBrands = async (): Promise<BrandDto[]> => {
    const response = await api<PaginatedResponse<PublicBrandDto>>('/public/brands', {
      query: {
        page: 1,
        page_size: 100,
        has_active_products: true,
      },
    })

    return response.items.map(brand => ({
      id: brand.id,
      name: brand.name,
      slug: brand.slug,
      description: brand.description,
      logo_url: brand.logo_url ?? null,
      website: brand.website ?? null,
      status: brand.status ?? 'active',
    }))
  }
  const getAvailableSlots = (masterId: number, serviceId: number | number[], date: string, durationMinutes?: number, signal?: AbortSignal) => {
    const serviceIds = Array.isArray(serviceId) ? serviceId : [serviceId]
    return withBookingTimeout(requestSignal => api<AvailableSlotDto[]>(`/public/masters/${masterId}/available-slots`, {
      signal: requestSignal, retry: 0,
      query: {
        service_id: serviceIds[0],
        service_ids: serviceIds,
        duration_minutes: durationMinutes,
        date,
      },
    }), 15000, signal)
  }
  const repeatBookingHeaders = (token: string) => ({
    'X-Repeat-Booking-Token': token,
  })
  const createBooking = async (
    payload: PublicBookingPayload,
    repeatBookingToken?: string,
  ): Promise<PublicBookingResult> => {
    const response = await api.raw<BookingDto>('/public/bookings', {
      method: 'POST',
      body: payload,
      headers: repeatBookingToken ? repeatBookingHeaders(repeatBookingToken) : undefined,
    })

    return {
      booking: response._data as BookingDto,
      browserSessionCreated: response.headers.get('x-customer-activity-session') === 'set',
    }
  }
  const getBookingAlternatives = (payload: BookingAlternativesPayload, signal?: AbortSignal) =>
    withBookingTimeout(requestSignal => api<BookingAlternativesResponseDto>('/public/booking-alternatives', { method: 'POST', body: payload, signal: requestSignal, retry: 0 }), 20000, signal)
  const getAvailabilityRange = (masterId: number, serviceIds: number[], startDate: string, endDate: string, durationMinutes: number, signal?: AbortSignal) =>
    withBookingTimeout(requestSignal => api<{ days: { date: string, status: 'available' | 'unavailable' }[] }>(`/public/masters/${masterId}/availability-range`, {
      query: { service_ids: serviceIds, start_date: startDate, end_date: endDate, duration_minutes: durationMinutes },
      signal: requestSignal, retry: 0,
    }), 20000, signal)
  const createWaitlistRequest = (payload: PublicWaitlistPayload) =>
    api<PublicWaitlistResponseDto>('/public/waitlist', { method: 'POST', body: payload })
  const recordBookingRecoveryEvent = (payload: BookingRecoveryEventPayload) =>
    api<BookingFunnelEventReceipt>('/public/booking-recovery/events', {
      method: 'POST',
      body: payload,
      keepalive: true,
      retry: 2,
      retryDelay: 200,
    })
  const claimWaitlistOffer = (token: string) =>
    api<WaitlistOfferClaimResponseDto>('/public/waitlist/offers/claim', {
      method: 'POST',
      body: { token },
    })
  // Keep the opaque capability transport in one place. Its caller retains it
  // only in memory after reading a private SMS fragment.
  const customerActivityHeaders = (token?: string) => token
    ? { 'X-Customer-Activity-Token': token }
    : undefined
  const resolveCustomerActivity = (token?: string) =>
    api<CustomerActivityResponseDto>('/public/customer-activity', {
      headers: customerActivityHeaders(token),
    })
  const cancelCustomerActivityBooking = (publicId: string, token?: string) =>
    api<void>(`/public/customer-activity/bookings/${encodeURIComponent(publicId)}/cancel`, {
      method: 'POST',
      headers: customerActivityHeaders(token),
    })
  const cancelCustomerActivityWaitlist = (publicId: string, token?: string) =>
    api<void>(`/public/customer-activity/waitlist/${encodeURIComponent(publicId)}/cancel`, {
      method: 'POST',
      headers: customerActivityHeaders(token),
    })
  const forgetCustomerActivityDevice = () =>
    api<void>('/public/customer-activity/browser-session/forget', {
      method: 'POST',
    })
  const resolveRepeatBooking = (token: string) =>
    api<RepeatBookingContextDto>('/public/repeat-booking/context', {
      headers: repeatBookingHeaders(token),
    })
  const startRepeatBooking = (token: string) =>
    api<RepeatBookingStartResponseDto>('/public/repeat-booking/start', {
      method: 'POST',
      headers: repeatBookingHeaders(token),
    })
  const recordBookingFunnelEvent = (payload: BookingFunnelEventPayload) =>
    api<BookingFunnelEventReceipt>('/public/booking-funnel/events', {
      method: 'POST',
      body: payload,
      keepalive: true,
      retry: 2,
      retryDelay: 200,
    })
  const resolveReviewRequest = (token: string) =>
    api<PublicReviewRequestDto>('/public/reviews/request', {
      headers: { 'X-Review-Token': token },
    })
  const recordReviewFormOpen = (token: string) =>
    api<void>('/public/reviews/request/open', {
      method: 'POST',
      headers: { 'X-Review-Token': token },
      keepalive: true,
      retry: 2,
      retryDelay: 200,
    })
  const submitReviewRequest = (payload: SubmitPublicReviewPayload) =>
    api<SubmitPublicReviewResponseDto>('/public/reviews/request', {
      method: 'POST',
      headers: { 'X-Review-Token': payload.token },
      body: {
        rating: payload.rating,
        comment: payload.comment,
      },
    })

  return {
    getServices,
    getServiceCatalog,
    getLocalLocation,
    getLocalEditorialSeoOverride,
    getMasters,
    resolveCampaignOffer,
    confirmCampaignOfferOpen,
    getMasterRatingSummary,
    getMasterReviews,
    getPages,
    getReviews,
    getBrands,
    getAvailableSlots,
    getAvailabilityRange,
    createBooking,
    getBookingAlternatives,
    createWaitlistRequest,
    recordBookingRecoveryEvent,
    claimWaitlistOffer,
    resolveCustomerActivity,
    cancelCustomerActivityBooking,
    cancelCustomerActivityWaitlist,
    forgetCustomerActivityDevice,
    resolveRepeatBooking,
    startRepeatBooking,
    recordBookingFunnelEvent,
    resolveReviewRequest,
    recordReviewFormOpen,
    submitReviewRequest,
  }
}
