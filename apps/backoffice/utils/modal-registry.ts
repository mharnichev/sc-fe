import type { Component } from 'vue'
import type { ProductSale } from '~/utils/productSales'
import type { CatalogAttribute, CatalogAttributeValue } from '~/composables/useBackofficeApi'
import type { CatalogAttributeModalResult } from '~/types/catalogAttribute'
import type { SeoRedirect } from '~/types/seoRedirect'
import type { CommerceDialogInput } from '~/components/modals/commerce/useCommerceDialog'
import type { InventoryReceiptEditInput, InventoryReceiptReviewInput, ReceiptEditAction } from '~/components/modals/inventory/receiptTypes'
import type { AudienceRule, MessageTemplate, MessagingCampaign, CustomerCommunicationProfile } from '~/types/messaging'
import type { SmsScenarioDefinition } from '~/components/messaging/smsScenario'
import type { CalendarAvailabilityRange, CalendarBusyRange, CalendarSelection } from '~/composables/useBookingCalendar'
import type { BaseService, Booking, Customer, Master, MasterService, Promotion, Service, ShopPromotion, TimeBlock } from '~/composables/useBackofficeApi'
import type { InventoryProduct } from '~/types/inventory'

export type BookingChange = { updated: Booking } | { deleted: number }

export interface BookingDetailsInput {
  bookingId: number
  personal?: boolean
  readOnly?: boolean
}

export interface BookingCalendarActionInput {
  masterId: number
  selection: CalendarSelection
  masters: Master[]
  services: Service[]
  promotions: Promotion[]
  busyRanges: CalendarBusyRange[]
  availabilityRanges: CalendarAvailabilityRange[]
}

type Kind = 'income' | 'expense'
export type BalanceEntry = {
  capital?: boolean
  automatic?: boolean
  scheduled?: boolean
  order_id?: number | null
  decision?: boolean | null
  review_reason?: string | null
  fee_pending?: boolean
  refund_conflict?: boolean
  receipt_id?: number | null
  id: string
  kind: Kind
  description: string
  amount_minor: number
  author_email: string
  created_at: string
  entry_date?: string | null
  updated_at?: string | null
  updated_by_email?: string | null
}

export interface BalanceDraft {
  capital: boolean
  editingId: string | null
  entryDate: string
  isIncome: boolean
  description: string
  amount: string | number | null
  saving: boolean
  loading: boolean
  formError: string
}

export interface InstallContent {
  locale: 'uk' | 'en'
  copy: { title: string, close: string, intro: string, steps: string[], note: string }
}

export interface ProductDetailsInput {
  photoIndex?: number
  productId: number
  name: string
  image?: string | null
  product?: InventoryProduct
  sale?: ProductSale
  period?: string
}

export interface InventorySearchInput {
  compactMobile?: boolean
  receiving?: boolean
  activeProductId?: number
}

export type CommerceKey = 'order.status' | 'order.cancel' | 'order.monoCancel' | 'pos.review' | 'pos.product' | 'pos.defer' | 'pos.cart' | 'sale.adminDetail' | 'rewards.detail' | 'rewards.filters' | 'rewards.transfer' | 'rewards.review'

export interface NavigationMenuInput {
  menuSections: { title: string, links: { label: string, to: string, icon: Component }[] }[]
  profileName: string
  profilePosition: string
  linkedMaster?: Master | null
  logout: () => Promise<void>
  isActive: (to: string) => boolean
}

export interface FilterPanelInput {
  formId: string
  dialogId: string
  title: string
  setTarget: (element: HTMLElement | null) => void
}

type ModalInputs = Record<CommerceKey, CommerceDialogInput> & {
  'catalog.attribute': { mode: 'attribute' | 'value', attribute?: CatalogAttribute | null, value?: CatalogAttributeValue | null, defaultName?: string, requireFirstValue?: boolean }
  'catalog.redirect': { redirect?: SeoRedirect }
  'app.install': { content: InstallContent }
  'attention.list': Record<string, never>

  'master.preview': { url: string, alt: string }
  'master.crop': { file: File, title: string, squareOnly?: boolean }
  'master.profile': { masterId: number, name: string, avatarUrl?: string | null, master?: Master | null, metrics?: { revenue: string, visits: string }, pending?: boolean }
  'master.identity': { masterId: number, displayName: string, imageUrl: string, initials: string, position: string }
  'messaging.recipients': { rules: AudienceRule[] }
  'messaging.sms': { definition: SmsScenarioDefinition, campaign: MessagingCampaign | null }
  'messaging.campaign': { campaign: MessagingCampaign, isNotifications: boolean }
  'messaging.template': { template?: MessageTemplate }
  'messaging.preferences': { customerId: number | string, draft: Partial<CustomerCommunicationProfile> }
  'messaging.manual': { customerId: number | string, draft: { message: string } }
  'inventory.receiptReview': InventoryReceiptReviewInput
  'inventory.receiptEdit': InventoryReceiptEditInput
  'product.details': ProductDetailsInput
  'inventory.camera': { lookupBarcode?: (barcode: string) => Promise<{ barcode?: string | null }> }
  'promotion.products': { promotionId: number, name: string }
  'balance.details': { entry: BalanceEntry, busy: boolean }
  'balance.form': { draft: BalanceDraft }
  'booking.calendarAction': BookingCalendarActionInput
  'booking.details': BookingDetailsInput
  'booking.blockDetails': { block: TimeBlock }
  'navigation.menu': NavigationMenuInput
  'common.filters': FilterPanelInput
  'common.confirm': {
    title: string
    message: string
    confirmLabel: string
    cancelLabel?: string
    destructive?: boolean
    contextItems?: { label: string, value: string }[]
  }
  'schedule.availability': {
    admin?: boolean
    masters?: Master[]
    initialMasterId?: number | null
    initialDate?: string
    initialStartTime?: string
    initialEndTime?: string
  }
  'schedule.block': { masters: Master[] }
  'schedule.myBlock': Record<string, never>
  'inventory.search': InventorySearchInput
  'customer.edit': { customer: Customer }
  'master.form': { master?: Master, masters?: Master[] }
  'service.form': { service?: BaseService }
  'service.master': { barberId: string, service?: MasterService, baseServiceOptions: BaseService[] }
  'service.mine': { barberId: number | string, service?: MasterService, baseServiceOptions: BaseService[], useOwnEndpoint: true }
  'promotion.form': { promotion?: Promotion }
  'promotion.shop': { promotion?: ShopPromotion, initialProductIds?: number[] }
}

export type ModalKey = keyof ModalInputs
export type ModalInput<K extends ModalKey> = ModalInputs[K]
export type ModalResult<K extends ModalKey> = K extends 'common.filters' | 'navigation.menu' | CommerceKey | 'attention.list' | 'app.install' | 'schedule.availability' | 'booking.details' | 'promotion.products' | 'product.details' | 'messaging.recipients' | 'master.identity' | 'master.profile' | 'master.preview' ? never
  : K extends 'catalog.attribute' ? CatalogAttributeModalResult
  : K extends 'master.crop' ? File
  : K extends 'balance.details' ? 'edit' | 'delete'
  : K extends 'booking.calendarAction' ? { action: 'booking', booking: Booking } | { action: 'block' }
  : K extends 'catalog.redirect' | 'common.confirm' | 'balance.form' | 'inventory.receiptEdit' | 'inventory.receiptReview' | 'messaging.manual' | 'messaging.preferences' | 'messaging.template' | 'messaging.campaign' | 'messaging.sms' ? true
  : K extends 'inventory.search' ? InventoryProduct
    : K extends 'customer.edit' ? Customer : string

export type ModalProgress<K extends ModalKey> =
  K extends 'inventory.receiptEdit' ? ReceiptEditAction
    : K extends 'inventory.receiptReview' ? boolean
    : K extends 'booking.details' ? BookingChange
    : K extends 'schedule.availability' | 'booking.calendarAction' ? string : never

export type ModalProgressHandler<K extends ModalKey> = (value: ModalProgress<K>) => void

export type ModalEvents<K extends ModalKey> = {
  'after-leave': []
  'update:modelValue': [value: boolean]
  resolve: [result: ModalResult<K>]
  progress: Parameters<ModalProgressHandler<K>>
}

const commerceIdentity = ({ identity }: CommerceDialogInput) => identity
const commerceDialog = () => import('~/components/modals/commerce/CommerceDialog.vue')

export const modalIdentity: { [K in ModalKey]: (props: ModalInput<K>) => string | number } = {
  'app.install': () => 'install',
  'attention.list': () => 'attention',
  'catalog.attribute': ({ mode, attribute, value, defaultName, requireFirstValue }) => JSON.stringify([mode, attribute?.id, value?.id, defaultName, requireFirstValue]),
  'catalog.redirect': ({ redirect }) => redirect?.id ?? 'new',
  'order.status': commerceIdentity,
  'order.cancel': commerceIdentity,
  'order.monoCancel': commerceIdentity,
  'pos.review': commerceIdentity,
  'pos.product': commerceIdentity,
  'pos.defer': commerceIdentity,
  'pos.cart': commerceIdentity,
  'sale.adminDetail': commerceIdentity,
  'rewards.detail': commerceIdentity,
  'rewards.filters': commerceIdentity,
  'rewards.transfer': commerceIdentity,
  'rewards.review': commerceIdentity,
  'master.preview': ({ alt }) => alt,
  'master.crop': ({ title }) => title,
  'master.profile': ({ masterId }) => masterId,
  'master.identity': ({ masterId }) => masterId,
  'messaging.recipients': ({ rules }) => JSON.stringify(rules),
  'messaging.sms': ({ definition, campaign }) => campaign?.id ?? definition.key,
  'messaging.campaign': ({ campaign }) => campaign.id,
  'messaging.template': ({ template }) => template?.id ?? 'new',
  'messaging.preferences': ({ customerId }) => customerId,
  'messaging.manual': ({ customerId }) => customerId,
  'inventory.receiptReview': ({ receiptId }) => receiptId,
  'inventory.receiptEdit': ({ item }) => item.id,
  'product.details': ({ productId }) => productId,
  'inventory.camera': () => 'camera',
  'promotion.products': ({ promotionId }) => promotionId,
  'balance.details': ({ entry }) => entry.id,
  'balance.form': ({ draft }) => draft.editingId ?? 'new',
  'booking.calendarAction': ({ masterId, selection }) => JSON.stringify([masterId, selection.startAt, selection.endAt]),
  'booking.details': ({ bookingId }) => bookingId,
  'booking.blockDetails': ({ block }) => block.id,
  'navigation.menu': () => 'navigation.menu',
  'common.filters': ({ formId }) => formId,
  'common.confirm': ({ title, message, confirmLabel, cancelLabel, destructive, contextItems }) =>
    JSON.stringify([title, message, confirmLabel, cancelLabel, destructive, contextItems]),
  'schedule.availability': ({ admin, initialMasterId, initialDate, initialStartTime, initialEndTime }) =>
    JSON.stringify([admin, initialMasterId, initialDate, initialStartTime, initialEndTime]),
  'schedule.block': () => 'new',
  'schedule.myBlock': () => 'new',
  'inventory.search': () => 'search',
  'customer.edit': ({ customer }) => customer.id,
  'master.form': ({ master }) => master?.id ?? 'new',
  'service.form': ({ service }) => service?.id ?? 'new',
  'service.master': ({ barberId, service }) => JSON.stringify([barberId, service?.id]),
  'service.mine': ({ barberId, service }) => JSON.stringify([barberId, service?.id]),
  'promotion.form': ({ promotion }) => promotion?.id ?? 'new',
  'promotion.shop': ({ promotion, initialProductIds }) => promotion?.id ?? JSON.stringify(initialProductIds ?? []),
}

export const modalRegistry = {
  'attention.list': () => import('~/components/modals/attention/InternalNotificationsModal.vue'),
  'app.install': () => import('~/components/modals/common/AppInstallModal.vue'),
  'catalog.attribute': () => import('~/components/modals/catalog/CatalogAttributeFormModal.vue'),
  'catalog.redirect': () => import('~/components/modals/catalog/SeoRedirectModal.vue'),
  'order.status': commerceDialog,
  'order.cancel': commerceDialog,
  'order.monoCancel': commerceDialog,
  'pos.review': commerceDialog,
  'pos.product': commerceDialog,
  'pos.defer': commerceDialog,
  'pos.cart': commerceDialog,
  'sale.adminDetail': commerceDialog,
  'rewards.detail': commerceDialog,
  'rewards.filters': commerceDialog,
  'rewards.transfer': commerceDialog,
  'rewards.review': commerceDialog,
  'master.preview': () => import('~/components/modals/masters/MasterImagePreviewModal.vue'),
  'master.crop': () => import('~/components/modals/masters/MasterImageCropDialog.vue'),
  'master.profile': () => import('~/components/modals/masters/MasterProfileModal.vue'),
  'master.identity': () => import('~/components/modals/masters/MasterIdentityModal.vue'),
  'messaging.recipients': () => import('~/components/modals/messaging/RecipientPreviewModal.vue'),
  'messaging.sms': () => import('~/components/modals/messaging/SmsScenarioModal.vue'),
  'messaging.campaign': () => import('~/components/modals/messaging/CampaignEditorModal.vue'),
  'messaging.template': () => import('~/components/modals/messaging/MessageTemplateModal.vue'),
  'messaging.preferences': () => import('~/components/modals/messaging/CommunicationPreferencesModal.vue'),
  'messaging.manual': () => import('~/components/modals/messaging/ManualMessageModal.vue'),
  'inventory.receiptReview': () => import('~/components/modals/inventory/InventoryReceiptItemReviewModal.vue'),
  'inventory.receiptEdit': () => import('~/components/modals/inventory/InventoryReceiptItemEditModal.vue'),
  'product.details': () => import('~/components/modals/products/ProductDetailsModal.vue'),
  'inventory.camera': () => import('~/components/modals/inventory/InventoryBarcodeCameraModal.vue'),
  'promotion.products': () => import('~/components/modals/promotions/ShopPromotionProductsModal.vue'),
  'balance.details': () => import('~/components/modals/balance/BalanceEntryDetailsModal.vue'),
  'balance.form': () => import('~/components/modals/balance/BalanceEntryFormModal.vue'),
  'booking.calendarAction': () => import('~/components/modals/bookings/BookingCalendarActionModal.vue'),
  'booking.details': () => import('~/components/modals/bookings/BookingDetailsHost.vue'),
  'booking.blockDetails': () => import('~/components/modals/bookings/BookingBlockDetailsModal.vue'),
  'navigation.menu': () => import('~/components/modals/navigation/NavigationModal.vue'),
  'common.filters': () => import('~/components/modals/common/FilterPanelModal.vue'),
  'common.confirm': () => import('~/components/modals/common/ConfirmActionModal.vue'),
  'schedule.availability': () => import('~/components/modals/schedule/AvailabilityWindowFormModal.vue'),
  'schedule.block': () => import('~/components/modals/schedule/TimeBlockFormModal.vue'),
  'schedule.myBlock': () => import('~/components/modals/schedule/MyTimeBlockFormModal.vue'),
  'inventory.search': () => import('~/components/modals/inventory/InventoryQuickSearchModal.vue'),
  'customer.edit': () => import('~/components/modals/customers/CustomerEditModal.vue'),
  'master.form': () => import('~/components/modals/masters/MasterFormModal.vue'),
  'service.form': () => import('~/components/modals/services/BaseServiceFormModal.vue'),
  'service.master': () => import('~/components/modals/services/MasterServiceFormModal.vue'),
  'service.mine': () => import('~/components/modals/services/MyServiceFormModal.vue'),
  'promotion.form': () => import('~/components/modals/promotions/PromotionFormModal.vue'),
  'promotion.shop': () => import('~/components/modals/promotions/ShopPromotionFormModal.vue'),
} satisfies Record<ModalKey, () => Promise<{ default: Component }>>
