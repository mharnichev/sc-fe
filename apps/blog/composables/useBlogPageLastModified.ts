import { blogLastModifiedHeader, blogPageLastmod, type BlogIndexablePagePath } from '~/data/pageMetadata'

export const useBlogPageLastModified = (path: BlogIndexablePagePath) => {
  const lastmod = blogPageLastmod(path)
  if (!lastmod) return null

  useResponseHeader('Last-Modified').value = blogLastModifiedHeader(lastmod)
  return lastmod
}
