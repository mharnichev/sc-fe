import type { Ref } from 'vue'
import { catalogItemListSchema, type CatalogListEntry } from '~/utils/catalogItemList'

export const useCatalogItemList = (
  entries: Ref<CatalogListEntry[]>,
  canonical: Ref<string | null | undefined>,
  kind: 'products' | 'brands' = 'products',
) => {
  const { locale } = useShopLocale()
  useHead(() => {
    const schema = canonical.value && catalogItemListSchema(entries.value, locale.value, canonical.value, kind)
    return {
      script: schema ? [{
        key: 'catalog-item-list-structured-data',
        type: 'application/ld+json',
        innerHTML: JSON.stringify(schema).replace(/</g, '\\u003c'),
      }] : [],
    }
  })
}
