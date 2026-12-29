import type { RouteMeta } from 'vue-router'
import type { OrderItemResponse, OrderSummary, PaginatedResponse } from '~/composables/useBackofficeApi'

type Channel = 'shop' | 'backoffice_pos' | 'unknown'
type Archive = 'active' | 'archived'
type Summary = { items: OrderItemResponse[], seller?: number | null }

const classify = ({ channel }: OrderSummary): Channel =>
  channel === 'shop' || channel === 'backoffice_pos' ? channel : 'unknown'

const initial = () => ({ archive: 'active' as Archive, page: 1, search: '', draft: '' })
const pageSize = 20

// Hand off one in-flight request from the authenticated navigation only.
const initialReads = new WeakMap<RouteMeta, {
  owner: number
  revision: number
  request: Promise<PaginatedResponse<OrderSummary>>
}>()

export function startOrderList(meta: RouteMeta, archive: Archive) {
  const auth = useAuthStore()
  if (!auth.user || auth.pendingPrincipalChange) return
  const request = useBackofficeApi().getOrders(1, 100, { archive })
  // A cancelled navigation may never mount the page.
  void request.catch(() => {})
  initialReads.set(meta, { owner: auth.user.id, revision: auth.sessionRevision, request })
}

export function useOrderList() {
  const api = useBackofficeApi()
  const route = useRoute()
  const router = useRouter()
  const auth = useAuthStore()
  const barber = computed(() => auth.user?.role === 'barber' && !auth.user.is_superuser)
  const filters = reactive({ shop: initial(), backoffice_pos: initial(), unknown: initial() })
  const channel = computed<Channel>(() => {
    if (route.query.channel === 'unknown') return 'unknown'
    return barber.value || route.query.channel === 'backoffice_pos' ? 'backoffice_pos' : 'shop'
  })
  const current = computed(() => filters[channel.value])
  const hasUnknown = ref(false)
  watch(() => [channel.value, route.query.archive], () => {
    if (channel.value === 'unknown') hasUnknown.value = true
    const archive = route.query.archive === 'archived' ? 'archived' : 'active'
    if (archive !== current.value.archive) Object.assign(current.value, { archive, page: 1 })
  }, { immediate: true, flush: 'sync' })

  const select = (target: string | number, archive = filters[target as Channel].archive) =>
    router.push({ query: {
      channel: target === 'shop' ? undefined : target,
      archive: archive === 'active' ? undefined : archive,
    } })
  const submitSearch = () => {
    const search = current.value.draft.trim().slice(0, 120)
    Object.assign(current.value, { page: 1, search })
    refresh.value++
  }

  const rows = shallowRef<OrderSummary[]>([])
  const details = ref<Record<number, Summary | null>>({})
  const pending = ref(true)
  const error = ref(false)
  const more = ref(false)
  const refresh = ref(0)

  // The list endpoint paginates all channels together. Read up to one matching
  // row beyond the requested page, preserving server order and reusing pages.
  let cacheKey = ''
  let next = 1
  let exhausted = false
  const seen = new Set<number>()
  const groups: Record<Channel, OrderSummary[]> = { shop: [], backoffice_pos: [], unknown: [] }
  watch([channel, () => current.value.page, () => current.value.archive, refresh, () => auth.user?.id], async (_, __, onCleanup) => {
    let stale = false
    onCleanup(() => { stale = true })
    const target = channel.value
    const { archive, search, page } = current.value
    const key = JSON.stringify([auth.user?.id, archive, search, refresh.value])
    if (key !== cacheKey) {
      seen.clear()
      for (const group of Object.values(groups)) group.length = 0
      cacheKey = key
      exhausted = false
      next = 1
    }
    pending.value = true
    error.value = false
    details.value = {}
    const end = page * pageSize
    const orders = groups[target]
    try {
      while (!exhausted && orders.length <= end) {
        const first = initialReads.get(route.meta)
        initialReads.delete(route.meta)
        const result = first && next === 1 && !search && first.owner === auth.user?.id && first.revision === auth.sessionRevision
          ? await first.request
          : await api.getOrders(next, 100, { archive, search })
        if (stale) return
        for (const order of result.items) {
          if (seen.has(order.id)) continue
          seen.add(order.id)
          groups[classify(order)].push(order)
        }
        if (groups.unknown.length) hasUnknown.value = true
        exhausted = !result.items.length || next * result.page_size >= result.total
        next++
      }
      rows.value = orders.slice(end - pageSize, end)
      more.value = orders.length > end
    } catch {
      if (!stale) error.value = true
      return
    } finally {
      if (!stale) pending.value = false
    }

    // During a rolling release older API instances may still omit snapshots.
    const queue = rows.value.filter(order => {
      if (!Array.isArray(order.items)) return true
      details.value[order.id] = { items: order.items, seller: order.created_by_user_id }
      return false
    })
    if (!queue.length) return
    const worker = async () => {
      while (!stale && queue.length) {
        const order = queue.shift()!
        try {
          const detail = await api.getOrder(order.id)
          if (!stale) details.value[order.id] = { items: detail.items, seller: detail.created_by_user_id }
        } catch {
          if (!stale) details.value[order.id] = null
        }
      }
    }
    await Promise.all(Array.from({ length: 4 }, worker))
  }, { immediate: true })
  return { channel, barber, current, select, submitSearch, hasUnknown, rows, details, pending, error, more, refresh }
}
