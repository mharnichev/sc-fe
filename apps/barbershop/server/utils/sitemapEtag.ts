export const sitemapEtag = async (xml: string) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(xml))
  const hash = [...new Uint8Array(digest)]
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('')
  return `"sha256-${hash}"`
}
