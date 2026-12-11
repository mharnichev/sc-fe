export const sitemapEtag = async (xml: string) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(xml))
  const hash = [...new Uint8Array(digest)]
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('')
  return `W/"sha256-${hash}"`
}

export const matchesIfNoneMatch = (header: string | undefined, etag: string) => {
  if (!header) return false
  if (header.trim() === '*') return true

  const opaqueTag = etag.startsWith('W/') ? etag.slice(2) : etag
  if (!opaqueTag.startsWith('"') || !opaqueTag.endsWith('"')) return false
  for (const [, candidate] of header.matchAll(/(?:^|,)[ \t]*(?:W\/)?("[^"]*")[ \t]*(?=,|$)/g)) {
    if (candidate === opaqueTag) return true
  }
  return false
}
