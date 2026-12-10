export type ShopRedirectOrigin = 'manual' | 'automatic'

export interface ShopRedirect {
  id: number
  source_path: string
  target_path: string | null
  origin: ShopRedirectOrigin
  is_active: boolean
  created_at: string
}

export interface ShopRedirectListResponse {
  items: ShopRedirect[]
  total: number
}

export interface ShopRedirectCreatePayload {
  source_path: string
  target_path: string
}

export interface ShopRedirectUpdatePayload {
  source_path?: string
  target_path?: string
  is_active?: boolean
}
