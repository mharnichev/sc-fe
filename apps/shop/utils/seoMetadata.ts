import type { PublicProductDetailDto } from '../domain/catalog'

type Volume = NonNullable<PublicProductDetailDto['volume_variants']>[number]

export const siblingProductSchema = (volume: Volume, sku: string | null, locale: string, url: string) => {
  const name = (locale === 'en' ? volume.name_en : volume.name)?.trim()
  const price = Number(volume.price)
  if (!volume.is_available || !name || !Number.isFinite(price) || price <= 0 || !volume.image_url) return null
  const image = URL.parse(volume.image_url, url)
  if (!image || !['http:', 'https:'].includes(image.protocol)) return null

  return {
    '@type': 'Product',
    '@id': url + '#product',
    url,
    name,
    sku: sku || undefined,
    size: `${volume.volume_ml} ml`,
    image: image.href,
    // A purchasable sibling may be on backorder. Only the detail page knows its stock.
    offers: { '@type': 'Offer', url, priceCurrency: 'UAH', price },
  }
}

export const shopSocialImage = (origin: string) => new URL('/shop/videos/soulcuts-poster.webp', origin).href

export const normalizeShopSeoTitle = (value: string): string => value
  .replace(/\s+/gu, ' ')
  .replace(/\s*[|—–-]\s*Soul Cuts\s*$/iu, '')
  .trim()

export const shopSeoDescriptionExcerpt = (value: string, maximumLength = 155): string => {
  const text = value.replace(/\s+/gu, ' ').trim().replace(/^(?:опис товару|product description)\s*:\s*/iu, '')
  if (text.length <= maximumLength) return text

  const excerpt = text.slice(0, maximumLength)
  const lastSpace = excerpt.lastIndexOf(' ')
  const completeWords = lastSpace > 0 ? excerpt.slice(0, lastSpace) : excerpt.slice(0, maximumLength - 1)
  return `${completeWords.replace(/[\s.,;:!?-]+$/u, '')}…`
}

// Volumes belong to individual variants, not to the shared product name.
export const productGroupName = (name: string) =>
  name.trim().replace(/\s+\d+(?:[.,]\d+)?\s*(?:ml|мл|l|л)\.?$/iu, '')

// Merchant Center limits item_group_id to 50 characters. Keep short merchant keys intact.
export const merchantGroupId = async (key: string | null) => {
  if (!key || key.length <= 50) return key
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))
  return 'g-' + Array.from(new Uint8Array(digest, 0, 24), byte => byte.toString(16).padStart(2, '0')).join('')
}

// Match the full localized name so a rename or a new size cannot inherit stale copy.
const productTitles = new Map([
  [
    'American Crew Energizing Shampoo, Conditioner and Body wash Ginger Tea 250 ml',
    'American Crew Ginger Tea 3-in-1 Wash 250 ml',
  ],
  [
    'Men\'s Leave-In Hair Conditioner — Depot Hair Treatments No. 202 Complete Leave-In Conditioner 100 ml',
    'Depot No. 202 Complete Leave-In Conditioner 100 ml',
  ],
  [
    'Anti-Ageing Moisturizer for Men — Morgans Age Defying Moisturiser For Men',
    'Morgan’s Age Defying Moisturiser for Men',
  ],
  [
    'American Crew Energizing Shampoo, Conditioner and Body wash Ginger Tea 1000мл',
    'American Crew Ginger Tea 3-в-1 1000 мл',
  ],
  [
    'Strengthening Hair Tonic — American Crew AAnti-Hairloss Scalp Lotion 100 ml',
    'American Crew Anti-Hairloss Scalp Lotion 100 ml',
  ],
  [
    'Deep Cleansing Shampoo — Uppercut Deluxe Detox and Degrease Shampoo 240 ml',
    'Uppercut Deluxe Detox and Degrease Shampoo 240 ml',
  ],
  [
    'Revitalizing Shampoo — Hawkins & Brimble Revitalising Shampoo Eco-Refillable 300 ml',
    'Hawkins & Brimble Revitalising Shampoo Refillable 300 ml',
  ],
  [
    'Strengthening Anti-Hairloss Shampoo — Depot No.105 Invigorating Shampoo 250 ml',
    'Depot No. 105 Invigorating Shampoo 250 ml',
  ],
  [
    'Revitalizing Shampoo — Hawkins & Brimble Revitalising Shampoo Pouch 300 ml',
    'Hawkins & Brimble Revitalising Shampoo Pouch 300 ml',
  ],
  [
    'American Crew Energizing Shampoo, Conditioner and Body wash Ginger Tea 250мл',
    'American Crew Ginger Tea 3-в-1 250 мл',
  ],
  [
    'Moisturizing Shampoo for Dry Hair — Morgan`s Revitalising Keratin Shampoo Brazilian Orange 250 ml',
    'Morgan’s Revitalising Keratin Shampoo Brazilian Orange 250 ml',
  ],
  [
    'Moisturizing Beard Shampoo — Depot No. 501 Moisturizing & Clarifying Beard Shampoo 250 ml',
    'Depot No. 501 Moisturizing & Clarifying Beard Shampoo 250 ml',
  ],
  [
    'American Crew Energizing Shampoo, Conditioner and Body wash Ginger Tea 1000 ml',
    'American Crew Ginger Tea 3-in-1 Wash 1000 ml',
  ],
  [
    'Men\'s Face Cream — The BlueBeards Revenge Cooling Moisturiser 100 ml NEW',
    'The Bluebeards Revenge Cooling Moisturiser 100 ml',
  ],
  [
    'Deep Cleansing Charcoal Shampoo — Depot No. 108 Hair Cleansings Detoxifying Charcoal Shampoo 250 ml',
    'Depot No. 108 Detoxifying Charcoal Shampoo 250 ml',
  ],
  [
    'Intensive Anti-Dandruff Cream Shampoo — Depot No. 106 Dandruff Control Shampoo 125 ml',
    'Depot No. 106 Dandruff Control Shampoo 125 ml',
  ],
  [
    'Moisturizing Beard Shampoo "Elegant Sage" — Depot No. 501 Moisturizing & Clarifying Beard Shampoo 250 ml',
    'Depot No. 501 Beard Shampoo Elegant Sage 250 ml',
  ],
  [
    'Morgans Luxury Beard Oil 50мл (Bergamot, Lime, Green Tea, Musk & Sandal)',
    'Morgan’s Luxury Beard Oil з бергамотом і лаймом 50 мл',
  ],
  [
    'Strengthening Anti-Hairloss Shampoo — Depot No. 105 Invigorating Shampoo 1000 ml',
    'Depot No. 105 Invigorating Shampoo 1000 ml',
  ],
  [
    'Soothing Anti-Ageing Aftershave Balm — Morgans Anti-Ageing After-Shave Balm 100 ml',
    'Morgan’s Anti-Ageing After-Shave Balm 100 ml',
  ],
  [
    'Matte Styling Pomade — Uppercut Matte Pomade Ltd Edition – Blacklight 100 g',
    'Uppercut Matte Pomade Blacklight Limited Edition 100 g',
  ],
  [
    'Refreshing Hair & Body Shampoo — Depot No. 606 Sport Hair & Body Shampoo 250 ml',
    'Depot No. 606 Sport Hair & Body Shampoo 250 ml',
  ],
  [
    'Morgans Luxury Beard Oil 50 ml (Bergamot, Lime, Green Tea, Musk & Sandal)',
    'Morgan’s Luxury Beard Oil Bergamot & Lime 50 ml',
  ],
  [
    'Moisturizing Hair Styling Cream — Reuzel Hydrating Styling Cream 100 ml Rosemary Mint',
    'Reuzel Hydrating Styling Cream Rosemary Mint 100 ml',
  ],
  [
    'Moisturizing Face & Neck Cream — Depot No. 803 Daily Face Moisturizer 65 ml',
    'Depot No. 803 Daily Face Moisturizer 65 ml',
  ],
])

export const productSeoTitle = (name: string) => productTitles.get(name.trim()) || name
