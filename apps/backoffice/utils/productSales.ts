export type Channel = 'shop' | 'backoffice_pos'
export interface SalesAmounts {
  units: number | null
  gross_minor: number
  refunds_minor: number
  cost_minor: number | null
  original_fee_minor: number | null
  after_bank_minor: number | null
  fees_minor: number | null
  rewards_minor: number | null
  direct_expenses_minor: number | null
  contribution_minor: number | null
}
export interface ProductSalesReport {
  as_of: string
  purchased_minor?: number | null
  recovered_minor?: number | null
  recovered_estimated?: boolean
  owner_capital_minor?: number
  replenishment?: { product_id: number, name: string, units: number, amount_minor: number | null, estimate: boolean }[]
  journal_balance_minor?: number | null
  total: SalesAmounts
  channels: (SalesAmounts & { channel: Channel })[]
  products: (SalesAmounts & {
    product_id: number
    display_image_url?: string | null
    name: string
    channel: Channel
    masters?: { master_id: number, name: string, avatar_url: string | null, amount_minor: number | null }[]
    reward_bps: number | null
    issues: string[]
  })[]
  product_count: number
  issues: string[]
  overhead_minor: number | null
  taxes_minor: number | null
  net_profit_minor: number | null
  stock: {
    units: number
    reserved: number
    cost_minor: number | null
    known_cost_minor?: number | null
    missing_cost_units: number
    retail_minor: number | null
  }
}

export type ProductSale = ProductSalesReport['products'][number]
export const salesChannels: Record<Channel, string> = { shop: 'Сайт', backoffice_pos: 'Барбершоп' }
const fmt = new Intl.NumberFormat('uk-UA', { style: 'currency', currency: 'UAH' })
export const salesMoney = (value: number | null) => value == null ? '—' : fmt.format(value / 100)
export const salesColumns = [
  ['units', 'Продано, шт.'], ['gross_minor', 'Продажі'], ['refunds_minor', 'Повернення'],
  ['cost_minor', 'Собівартість'], ['original_fee_minor', 'Комісія при оплаті'], ['after_bank_minor', 'Після банку й закупки'], ['rewards_minor', 'Майстрам'],
  ['direct_expenses_minor', 'Інші витрати'], ['contribution_minor', 'Після прямих витрат'],
] as const satisfies ReadonlyArray<readonly [keyof SalesAmounts, string]>
export function beforeFeeReview(row: SalesAmounts) {
  if (row.cost_minor == null || row.original_fee_minor == null) return null
  return row.gross_minor - row.refunds_minor - row.cost_minor - row.original_fee_minor
}
