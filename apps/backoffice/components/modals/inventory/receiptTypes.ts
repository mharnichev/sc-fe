import type { InventoryProduct, InventoryReceiptItem, ReceiptAllocation } from '~/types/inventory'

export interface InventoryReceiptEditInput {
  item: InventoryReceiptItem
  product?: InventoryProduct
  posted: boolean
  pending: boolean
  locked: boolean
  error: string
}

export type ReceiptEditAction =
  | { kind: 'save', values: { quantity: number, purchase_unit_cost: string, reason: string, allocations?: ReceiptAllocation[] } }
  | { kind: 'remove' }
  | { kind: 'retry' }

export interface ReceiptReviewDraft {
  quantity: number | null
  unitCost: number | null
}

export interface InventoryReceiptReviewInput extends ReceiptReviewDraft {
  product: InventoryProduct
  adding: boolean
  addLocked: boolean
  posting: boolean
  errorMessage: string
}
