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
