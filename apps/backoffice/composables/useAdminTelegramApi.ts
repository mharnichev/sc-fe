import type { AdminTelegramLink, AdminTelegramState, AdminTelegramSummary } from '~/types/adminTelegram'

export const useAdminTelegramApi = () => {
  const api = useApi()
  const base = '/backoffice/admin-telegram'
  return {
    getMine: () => api<AdminTelegramState>(`${base}/me`, { cache: 'no-store' }),
    createLink: () => api<AdminTelegramLink>(`${base}/me/link`, { method: 'POST', body: {}, retry: 0 }),
    confirm: (code: string) => api<AdminTelegramState>(`${base}/me/confirm`, { method: 'POST', body: { code }, retry: 0 }),
    setNewOrders: (new_orders: boolean) => api<AdminTelegramState>(`${base}/me`, { method: 'PATCH', body: { new_orders }, retry: 0 }),
    disconnect: () => api<AdminTelegramState>(`${base}/me`, { method: 'DELETE', retry: 0 }),
    listUsers: () => api<AdminTelegramSummary[]>(`${base}/users`, { cache: 'no-store' }),
  }
}
