import { matchesIfNoneMatch } from '@shared-utils'
import { homeSnapshots, pendingHomes } from '../plugins/home'

export default defineEventHandler(async (event) => {
  if (event.method !== 'GET' && event.method !== 'HEAD') return
  if (event.path !== '/' && event.path !== '/en/') return
  if (getRequestHeader(event, 'authorization') || getRequestHeader(event, 'cache-control')?.includes('no-cache')) return
  if (getRequestURL(event).host !== new URL(useRuntimeConfig(event).public.siteUrl).host) return

  const cached = homeSnapshots.get(event.path)
  const page = cached && cached.expiresAt > Date.now() ? cached : await pendingHomes.get(event.path)
  if (!page) return

  setHeader(event, 'Content-Type', 'text/html; charset=utf-8')
  if (!page.expiresAt) {
    setHeader(event, 'Cache-Control', 'no-store')
    return event.method === 'HEAD' ? '' : page.html
  }
  setHeader(event, 'Cache-Control', 'public, no-cache')
  setHeader(event, 'ETag', page.etag)
  setHeader(event, 'Server-Timing', 'home-html;desc="hit"')
  if (matchesIfNoneMatch(getRequestHeader(event, 'if-none-match'), page.etag)) {
    setResponseStatus(event, 304)
    return ''
  }
  return event.method === 'HEAD' ? '' : page.html
})
