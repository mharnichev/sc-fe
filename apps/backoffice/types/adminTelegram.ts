export interface AdminTelegramState {
  available: boolean
  eligible: boolean
  connected: boolean
  new_orders: boolean
  pending: null | 'start' | 'confirm'
  expires_at: string | null
}

export interface AdminTelegramLink {
  connect_link: string
  expires_at: string
}

export interface AdminTelegramSummary {
  admin_id: number
  connected: boolean
  new_orders: boolean
}
