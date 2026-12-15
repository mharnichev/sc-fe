import { appendResponseHeader, splitCookiesString } from 'h3'

const publicApiPrefix = 'public/'
const homepageReads = new Set(['public/masters', 'public/reviews', 'public/service-catalog', 'public/booking-promotions'])
const publicPageRead = /^public\/(?:local-editorial\/|services$|reviews\/masters\/\d+(?:\/summary)?$)/
const customerActivityCookieName = 'sc_customer_activity'
const reviewTokenHeaderPaths = new Set([
  'public/reviews/request',
  'public/reviews/request/open',
])
const repeatBookingTokenHeaderPaths = new Set([
  'public/repeat-booking/context',
  'public/repeat-booking/start',
  'public/bookings',
])
const isCustomerActivityPath = (path: string) =>
  path === 'public/customer-activity' || path.startsWith('public/customer-activity/')
const canSetCustomerActivitySession = (path: string) =>
  path === 'public/bookings' || isCustomerActivityPath(path)

const normalizeUpstreamBase = (value: string) => value.replace(/\/+$/, '')

// Identical anonymous reads can share an in-flight call, never a completed
// response. Keep request-specific status codes and error headers on each event.
const pending = new Map<string, ReturnType<typeof fetchPublicRead>>()

function fetchPublicRead(url: URL, headers: Headers) {
  const timeout = url.pathname.endsWith('/public/service-catalog') ? 5000 : 2500
  return $fetch.raw(url.href, { headers, timeout, ignoreResponseError: true, retry: 0 })
}

function publicReadResponse(url: URL, headers: Headers) {
  const key = JSON.stringify([url.href, headers.get('accept'), headers.get('content-type')])
  const active = pending.get(key)
  if (active) return active
  const task = fetchPublicRead(url, headers).finally(() => pending.delete(key))
  pending.set(key, task)
  return task
}

export default defineEventHandler(async (event) => {
  const path = event.context.params?.path || ''
  const pathSegments = Array.isArray(path) ? path : [path]
  const apiPath = pathSegments.filter(Boolean).join('/')

  if (!apiPath.startsWith(publicApiPrefix) || apiPath.includes('..')) {
    throw createError({
      statusCode: 404,
      statusMessage: 'API route not found',
    })
  }

  const config = useRuntimeConfig()
  const method = getMethod(event)
  const publicRead = method === 'GET' && (homepageReads.has(apiPath) || publicPageRead.test(apiPath))
  // Match sitemap reads on the internal API. Token-bearing flows keep their own upstream.
  const base = publicRead ? config.apiBase : config.apiUpstreamBase
  const upstreamUrl = new URL(`${normalizeUpstreamBase(base)}/${apiPath}`)
  upstreamUrl.search = getRequestURL(event).search

  const requestHeaders = new Headers()
  const contentType = getHeader(event, 'content-type')
  const accept = getHeader(event, 'accept')
  const reviewToken = reviewTokenHeaderPaths.has(apiPath)
    ? getHeader(event, 'x-review-token')
    : undefined
  const repeatBookingToken = repeatBookingTokenHeaderPaths.has(apiPath)
    ? getHeader(event, 'x-repeat-booking-token')
    : undefined
  const customerActivityToken = isCustomerActivityPath(apiPath)
    ? getHeader(event, 'x-customer-activity-token')
    : undefined
  const customerActivityCookie = isCustomerActivityPath(apiPath)
    ? getHeader(event, 'cookie')
    : undefined

  if (contentType) requestHeaders.set('content-type', contentType)
  if (accept) requestHeaders.set('accept', accept)
  if (reviewToken) requestHeaders.set('x-review-token', reviewToken)
  if (repeatBookingToken) requestHeaders.set('x-repeat-booking-token', repeatBookingToken)
  if (customerActivityToken) requestHeaders.set('x-customer-activity-token', customerActivityToken)
  if (customerActivityCookie) requestHeaders.set('cookie', customerActivityCookie)

  const response = publicRead
    ? await publicReadResponse(upstreamUrl, requestHeaders).catch((error: unknown) => {
        setHeader(event, 'cache-control', 'no-store')
        setHeader(event, 'retry-after', 30)
        throw createError({ statusCode: 503, statusMessage: 'Public data temporarily unavailable', cause: error })
      })
    : await $fetch.raw(upstreamUrl.toString(), {
        method,
        body: method === 'GET' || method === 'HEAD' ? undefined : await readRawBody(event),
        headers: requestHeaders,
        ignoreResponseError: true,
        retry: 0,
      })

  setResponseStatus(event, response.status)

  const responseContentType = response.headers.get('content-type')
  const cacheControl = response.headers.get('cache-control')
  const etag = response.headers.get('etag')
  const setCookieHeaders = canSetCustomerActivitySession(apiPath)
    ? ((response.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.()
        || splitCookiesString(response.headers.get('set-cookie') || ''))
    : []
  const browserSessionWasSet = apiPath === 'public/bookings'
    && setCookieHeaders.some(cookie => cookie.trimStart().startsWith(`${customerActivityCookieName}=`))

  if (responseContentType) setHeader(event, 'content-type', responseContentType)
  if (cacheControl) setHeader(event, 'cache-control', cacheControl)
  if (etag) setHeader(event, 'etag', etag)
  if (apiPath === 'public/bookings/quote') {
    setHeader(event, 'cache-control', 'no-store, private')
    setHeader(event, 'pragma', 'no-cache')
  }
  for (const setCookie of setCookieHeaders) {
    appendResponseHeader(event, 'set-cookie', setCookie)
  }
  if (browserSessionWasSet) {
    // This exposes only the fact that the HttpOnly session was set, never its value.
    setHeader(event, 'x-customer-activity-session', 'set')
  }
  if (isCustomerActivityPath(apiPath)) {
    setHeader(event, 'cache-control', 'no-store, private')
    setHeader(event, 'pragma', 'no-cache')
    setHeader(event, 'vary', 'Cookie, X-Customer-Activity-Token')
  }
  if (apiPath.startsWith('public/repeat-booking/')) {
    setHeader(event, 'cache-control', 'no-store, private')
    setHeader(event, 'pragma', 'no-cache')
    setHeader(event, 'vary', 'X-Repeat-Booking-Token')
  }
  if (apiPath.startsWith('public/campaign-offers/')) {
    setHeader(event, 'cache-control', 'no-store, private')
    setHeader(event, 'pragma', 'no-cache')
  }

  return response._data
})
