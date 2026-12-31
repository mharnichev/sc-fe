export interface PosCapabilities {
  mode: 'mono_checkbox'; currency: 'UAH'; max_quantity: 1
  cart_limits?: { max_items: number; max_quantity: number }
  can_start_cash?: boolean; can_search: boolean; can_start: boolean; can_view_admin_sales: boolean
  automatic_reconciliation_enabled: boolean; poll_after_ms: number; blocking_reasons: string[]
}
export interface PosOffer {
  barbershop_price?: string | number | null; effective_shop_price?: string | number | null
  id: number; name: string; brand_name: string | null; sku: string | null; barcode: string | null
  display_image_urls?: string[]
  image_url: string | null; variant_label: string | null; amount_minor: number; currency: 'UAH'
  available_quantity: number; can_sell: boolean; blocking_reasons: string[]
}
export interface PosPage<T> { items: T[]; total: number; page: number; page_size: number }
export interface PosCreate { intent_id: string; product_id: number; quantity: 1; expected_amount_minor: number; currency: 'UAH' }
export interface PosCartRequest {
  items: { product_id: number; quantity: number }[]
  promo_code: string | null
  promotion_id?: number | null
}
export interface PosCartCreate extends PosCartRequest {
  cash_received_and_handed_over_minor?: number
  intent_id: string
  quote_revision: string
  currency: 'UAH'
}
export interface PosCartPromotion { id: number; name: string; product_ids: number[] }
export interface PosCartQuote {
  items: {
    product_id: number; quantity: number; base_unit_minor: number; unit_minor: number
    promotion_id: number | null; promotion_name: string | null; promotion_code: string | null
    discount_source: 'automatic' | 'selected_promotion' | 'promo_code' | null
    subtotal_minor: number; discount_minor: number; amount_minor: number
  }[]
  subtotal_minor: number
  discount_minor: number
  amount_minor: number
  applied_promo_code: string | null
  promotion_id: number | null
  available_promotions: PosCartPromotion[]
  quote_revision: string
  currency: 'UAH'
}
export interface PosInvoiceRecovery {
  reference: string
  requested_at: string
  can_attach: boolean
}
export type MonoPaymentUrlSource = 'mono_authenticated_create_v1'

export interface PosCheckout {
  checkout_id: string; intent_id: string; order_id: number; revision: number; created_at: string
  employee: { user_id: number; master_id: number | null; display_name: string }
  items: { product_id: number; name: string; sku: string | null; barcode: string | null; image_url: string | null; variant_label: string | null; quantity: number; unit_minor: number; total_minor: number }[]
  order_status: 'pending' | 'confirmed' | 'paid' | 'completed' | 'cancelled'
  amount_minor: number; currency: 'UAH'
  status: 'prepared' | 'creating_invoice' | 'awaiting_payment' | 'payment_processing' | 'paid_receipt_pending' | 'ready_to_handover' | 'completed' | 'requires_review'
  payment: { provider: 'monobank' | 'cash'; status: 'not_started' | 'pending' | 'processing' | 'paid' | 'failed' | 'expired' | 'reversed' | 'unknown'; invoice_id: string | null; confirmed_at: string | null; qr_payload: string | null; payment_url_source?: MonoPaymentUrlSource | null; payment_url_expires_at?: string | null }
  receipt: { issuer: 'checkbox' | null; status: 'not_requested' | 'pending' | 'accepted' | 'failed' | 'requires_review'; recorded_at: string | null; pdf_url: string | null }
  handover: { status: 'not_ready' | 'ready' | 'handed_over'; actor_user_id: number | null; handed_over_at: string | null }
  actions: { can_resume: boolean; can_refresh: boolean; can_handover: boolean; can_recover_invoice: boolean; can_start_new: boolean; can_verify_invoice?: boolean; can_close?: boolean }
  poll_after_ms: number; blocking_reasons: string[]
  invoice_recovery?: PosInvoiceRecovery | null
}

export interface PosSaleSummary {
  refunded?: boolean
  stock_outcome?: 'goods_returned' | 'reserve_released' | null
 order_id: number; checkout_id: string | null; intent_id: string | null; created_at: string; employee: PosCheckout['employee']; items: { product_id: number; image_url?: string | null; variant_label?: string | null; name: string; sku: string | null; quantity: number; unit_minor: number; total_minor: number }[]; amount_minor: number; currency: 'UAH'; order_status: PosCheckout['order_status']; status: PosCheckout['status']; payment_status: PosCheckout['payment']['status']; receipt_status: PosCheckout['receipt']['status']; handover_status: PosCheckout['handover']['status']; source: 'quick_pos' | 'existing_mono_pos'
}
export interface PosSaleDetail extends PosSaleSummary {
  operations?: {
    kind: 'cancelled' | 'refunded' | 'goods_returned'
    at: string
    actor: PosCheckout['employee'] | null
    reason: string | null
    external: boolean
  }[]
  can_manual_cancel?: boolean
  manual_cancel_reason?: string | null
  can_check_expired_close?: boolean
  revision: number
  blocking_reasons: string[]
  payment: PosCheckout['payment']
  receipt: PosCheckout['receipt']
  handover: PosCheckout['handover']
  actions: PosCheckout['actions']
  invoice_recovery?: PosInvoiceRecovery | null
}
