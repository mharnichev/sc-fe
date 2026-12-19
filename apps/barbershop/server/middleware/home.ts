import { homeSnapshotPath } from '../../utils/seoBooking'
import { homeSnapshots, pendingHomes, readMediaRevision } from '../plugins/home'

export default defineEventHandler(async (event) => {
  if (event.method !== 'GET' && event.method !== 'HEAD') return
  const url = getRequestURL(event)
  const path = homeSnapshotPath(url)
  if (!path) return
  if (getRequestHeader(event, 'authorization') || getRequestHeader(event, 'cache-control')?.includes('no-cache')) return
  if (url.host !== new URL(useRuntimeConfig(event).public.siteUrl).host) return

  const cached = homeSnapshots.get(path)
  const page = cached && cached.expiresAt > Date.now() ? cached : await pendingHomes.get(path)
  if (!page?.mediaRevision || page.mediaRevision !== await readMediaRevision(useRuntimeConfig(event).apiBase)) return

  setHeader(event, 'Content-Type', 'text/html; charset=utf-8')
  if (!page.expiresAt) {
    setHeader(event, 'Cache-Control', 'no-store')
    return event.method === 'HEAD' ? '' : page.html
  }
  return page.html
})
