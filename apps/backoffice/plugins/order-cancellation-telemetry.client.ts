import * as Sentry from '@sentry/vue'

type CancellationStage = 'read' | 'submit' | 'render'
const cancellationCodes = {
  read: 'order_cancellation_read_failed',
  submit: 'order_cancellation_submit_failed',
  render: 'order_archive_render_failed',
}

const actions = new Set([
  'auth', 'session', 'login', 'refresh', 'renew', 'verify-totp', 'setup', 'confirm', 'reset-email',
  'master-registrations', 'email-verifications', 'bookings', 'availability', 'time-blocks', 'calendar',
  'calendar-holds', 'booking-recovery', 'booking-services', 'services', 'masters', 'barbers', 'customers',
  'orders', 'pos', 'payments', 'refunds', 'shipments', 'returns', 'cancellation', 'sales', 'qr-payment-attempts',
  'fiscal-documents', 'fiscal-automations', 'fiscal', 'shop-balance', 'entries', 'master-mono', 'rewards',
  'inventory', 'receipts', 'movements', 'counts', 'products', 'brands', 'categories', 'promotions',
  'shop-promotions', 'reviews', 'statistics', 'dashboard', 'messaging', 'campaigns', 'segments',
  'templates', 'blog', 'integrations', 'status', 'pricing', 'schedule', 'settings', 'upload', 'send',
])

const criticalDetails = new Set([
  'principal_context_changed', 'idempotency_conflict', 'resolution_identity_conflict',
])

function classifyRequest(path: string, method: string) {
  const segments = path.split('/')
  const resource = segments[1]
  if (resource !== 'backoffice' && resource !== 'public') return
  const operation = segments.slice(2).filter(segment => actions.has(segment)).slice(0, 4).join('.') || 'other'
  const verb = /^(GET|POST|PATCH|PUT|DELETE|HEAD)$/.test(method) ? method : 'OTHER'
  return { operation, method: verb, scope: resource }
}

type Operation = NonNullable<ReturnType<typeof classifyRequest>>
type Incident = {
  code: string
  route: string
  operation?: Operation
  status?: number
  requestId?: string | null
  kind?: string
  location?: string
}

function responseCode(response: Response, operation: Operation) {
  const status = response.status
  if (status === 408 || status === 504) return 'api_timeout'
  if (status >= 500) return 'api_server_error'
  if (status === 429) return 'api_rate_limited'
  if (operation.operation.startsWith('auth') || ['GET', 'HEAD'].includes(operation.method)) return
  if (status === 403) return 'api_write_forbidden'
  if (status === 409) return 'api_write_conflict'
  if (status === 404 || status === 405) {
    if (operation.scope === 'backoffice' && operation.method === 'POST'
      && ['bookings', 'masters.bookings'].includes(operation.operation)) return
    return 'api_write_endpoint_error'
  }
}

async function failureCode(response: Response, operation: Operation) {
  if ([400, 409, 422].includes(response.status)) {
    try {
      const { detail } = await response.clone().json()
      const code = typeof detail === 'string' ? detail : detail?.code
      if (criticalDetails.has(code)) return String(code)
    } catch { /* Non-JSON errors are classified by status. */ }
  }
  return responseCode(response, operation)
}

export default defineNuxtPlugin({
  name: 'backoffice-telemetry',
  enforce: 'pre',
  setup(nuxtApp) {
    const config = useRuntimeConfig().public
    if (!config.sentryDsn) return

    const router = useRouter()
    const routeName = () => String(router.currentRoute.value.matched.at(-1)?.name ?? 'startup')
    const marker = {}
    let base: URL
    try {
      base = new URL(config.apiBase, location.origin)
      Sentry.init({
        dsn: config.sentryDsn,
        environment: config.sentryEnvironment,
        release: config.sentryRelease || undefined,
        defaultIntegrations: false,
        integrations: [],
        sendDefaultPii: false,
        beforeSend(event, hint) {
          if (hint.data?.marker !== marker) return null
          const incident: Incident = hint.data.incident
          const { code, route, status, requestId, operation, kind } = incident
          const safeId = requestId && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(requestId)
          return {
            type: event.type,
            event_id: event.event_id,
            timestamp: event.timestamp,
            platform: 'javascript',
            environment: config.sentryEnvironment,
            release: config.sentryRelease || undefined,
            level: 'error',
            message: code,
            tags: { app: 'backoffice', code, route, ...operation, kind, location: incident.location, http_status: String(status ?? '') },
            contexts: safeId ? { diagnostic: { request_id: requestId } } : undefined,
            fingerprint: ['backoffice', code, route, operation?.scope ?? '', operation?.operation ?? '',
              operation?.method ?? '', String(status ?? ''), kind ?? '', incident.location ?? ''],
          }
        },
      })
    } catch { return }

    const recent = new Map<string, number>()
    const seen = new WeakSet<object>()
    function report(incident: Incident, cause?: unknown) {
      try {
        if (cause && typeof cause === 'object') {
          const source = cause instanceof Error ? cause.cause : undefined
          if (seen.has(cause) || (source && typeof source === 'object' && seen.has(source))) return
          if ('response' in cause && cause.response instanceof Response && seen.has(cause.response)) return
          seen.add(cause)
        }
        const now = Date.now()
        for (const [key, expires] of recent) {
          if (expires <= now) recent.delete(key)
        }
        const key = JSON.stringify([incident.code, incident.route, incident.operation, incident.status, incident.kind, incident.location])
        if (recent.has(key) || recent.size >= 30) return
        recent.set(key, now + 30_000)
        Sentry.captureEvent({ message: incident.code }, { data: { marker, incident } })
      } catch { /* Reporting must not interrupt backoffice operations. */ }
    }

    function runtimeError(code: string, cause: unknown) {
      if (cause instanceof Error && cause.name === 'AbortError') return
      const kind = cause instanceof Error && /^(Type|Range|Reference|Syntax|URI|ChunkLoad)Error$/.test(cause.name)
        ? cause.name : 'Error'
      const frame = cause instanceof Error && typeof cause.stack === 'string'
        ? cause.stack.split('\n').slice(1).find(line => line.includes('/_nuxt/'))
        : undefined
      const location = frame?.match(/\/_nuxt\/([\w.-]{1,64}\.m?js:\d{1,8}:\d{1,8})\)?$/)?.[1]
      report({ code, route: routeName(), kind, location }, cause)
    }

    const onError = (event: ErrorEvent) => runtimeError('javascript_error', event.error)
    const onRejection = (event: PromiseRejectionEvent) => runtimeError('unhandled_rejection', event.reason)
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    nuxtApp.hook('vue:error', error => runtimeError(
      /^\/orders(?:\/\d+)?\/?$/.test(router.currentRoute.value.path) ? cancellationCodes.render : 'vue_error', error,
    ))
    nuxtApp.hook('app:error', error => runtimeError('nuxt_error', error))
    const removeRouterHook = router.onError(error => runtimeError('navigation_error', error))

    const prefix = base.pathname.replace(/\/$/, '') + '/'
    const originalFetch = window.fetch
    const observedFetch: typeof window.fetch = async (input, init) => {
      const request = input instanceof Request ? input : undefined
      const url = new URL(request?.url ?? String(input), document.baseURI)
      const method = (init?.method ?? request?.method ?? 'GET').toUpperCase()
      const operation = url.origin === base.origin && url.pathname.startsWith(prefix)
        ? classifyRequest(url.pathname.slice(prefix.length - 1), method) : undefined
      if (!operation) return originalFetch(input, init)

      const route = routeName()
      const cancellation = operation.operation === 'orders.cancellation'
        ? (method === 'GET' ? cancellationCodes.read : cancellationCodes.submit)
        : undefined
      let response: Response
      try {
        response = await originalFetch(input, init)
      } catch (cause) {
        const reason = (init?.signal ?? request?.signal)?.reason ?? cause
        const name = reason instanceof Error ? reason.name : ''
        const cancelled = name === 'AbortError' || ((init?.signal ?? request?.signal)?.aborted && name !== 'TimeoutError')
        if (!cancelled && navigator.onLine) {
          const code = cancellation ?? (name === 'TimeoutError' ? 'api_timeout' : 'api_network_error')
          report({ code, route, operation }, cause)
        }
        throw cause
      }
      if (!response.ok) {
        const status = response.status
        const requestId = response.headers.get('x-request-id')
        void failureCode(response, operation).then(code => {
          if (!code) return
          if (cancellation && status >= 500) code = cancellation
          report({ code, route, operation, status, requestId }, response)
        })
      }
      return response
    }
    window.fetch = observedFetch
    if (import.meta.hot) {
      import.meta.hot.dispose(() => {
        if (window.fetch === observedFetch) window.fetch = originalFetch
        window.removeEventListener('error', onError)
        window.removeEventListener('unhandledrejection', onRejection)
        removeRouterHook()
      })
    }

    function reportOrderCancellationError(stage: CancellationStage, cause: unknown) {
      const error = cause as { response?: Response, statusCode?: number } | null
      const rawStatus = error?.response?.status ?? error?.statusCode
      const status = typeof rawStatus === 'number' && Number.isInteger(rawStatus) && rawStatus >= 100 && rawStatus <= 599
        ? rawStatus : undefined
      if (status && status < 500) return
      if (cause instanceof Error && cause.name === 'AbortError') return
      report({ code: cancellationCodes[stage], route: routeName(), status,
        requestId: error?.response?.headers?.get('x-request-id') }, error?.response ?? cause)
    }
    return { provide: { reportOrderCancellationError } }
  },
})
