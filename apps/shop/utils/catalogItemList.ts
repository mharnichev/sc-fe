import { shopPath } from './shopPaths'

export interface CatalogListEntry {
  name: string
  name_en?: string | null
  slug: string
  is_indexable?: boolean
}

export const catalogItemListSchema = (
  entries: CatalogListEntry[],
  locale: string,
  siteUrl: string,
  kind: 'products' | 'brands' = 'products',
) => {
  const items = entries.flatMap((entry) => {
    const name = kind === 'products' && locale === 'en' ? entry.name_en?.trim() : entry.name.trim()
    if (!name || entry.is_indexable === false) return []
    const url = new URL(shopPath(`/${kind}/${encodeURIComponent(entry.slug)}`, locale), siteUrl).href
    return [{ '@type': 'ListItem', position: 0, name, url }]
  }).map((item, index) => ({ ...item, position: index + 1 }))

  return items.length ? {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListOrder: 'https://schema.org/ItemListOrderUnordered',
    numberOfItems: items.length,
    itemListElement: items,
  } : null
}
