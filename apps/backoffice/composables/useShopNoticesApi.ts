import type { ShopNoticeDraft, ShopNoticeKind, ShopNoticeLocale, ShopNoticePreview, ShopNoticeTemplate } from '~/types/shopNotices'

export const useShopNoticesApi = () => {
  const api = useApi()
  const root = '/backoffice/shop-notices/templates'
  const path = (kind: ShopNoticeKind, locale: ShopNoticeLocale) => `${root}/${kind}/${locale}`
  return {
    list: () => api<ShopNoticeTemplate[]>(root),
    preview: (kind: ShopNoticeKind, locale: ShopNoticeLocale, draft: ShopNoticeDraft) =>
      api<ShopNoticePreview>(`${path(kind, locale)}/preview`, { method: 'POST', body: draft }),
    save: (kind: ShopNoticeKind, locale: ShopNoticeLocale, draft: ShopNoticeDraft & { version: number }) =>
      api<ShopNoticeTemplate>(path(kind, locale), { method: 'PUT', body: draft }),
  }
}
