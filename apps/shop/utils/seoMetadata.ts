export const shopSocialImage = (origin: string) => new URL('/shop/videos/soulcuts-poster.webp', origin).href

export const normalizeShopSeoTitle = (value: string): string => value
  .replace(/\s+/gu, ' ')
  .replace(/\s*[|—–-]\s*Soul Cuts\s*$/iu, '')
  .trim()

export const shopSeoDescriptionExcerpt = (value: string, maximumLength = 170): string => {
  const text = value.replace(/\s+/gu, ' ').trim()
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
