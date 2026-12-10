export interface BlogSitemapManifestItem {
  path: string
  lastmod?: string
}

export const blogSitemapLeaves: BlogSitemapManifestItem[] = [
  { path: '/blog/sitemap.xml' },
]
