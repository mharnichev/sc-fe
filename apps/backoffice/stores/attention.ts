import { attentionRole, parseAttentionPage } from '~/utils/attention'
import type { AttentionEvent, AttentionFilter } from '~/types/attention'

export const useAttentionStore = defineStore('attention', () => {
  const auth = useAuthStore()
  const api = useBackofficeApi()
  const role = computed(() => attentionRole(auth.user))
  const principal = computed(() => `${auth.user?.id}:${role.value}:${auth.sessionRevision}:${auth.principalTransitionRevision}`)
  const available = computed(() => Boolean(role.value && !auth.pendingPrincipalChange && !auth.principalCheckInProgress))
  const unread = ref(0)
  const items = ref<AttentionEvent[]>([])
  const nextBefore = ref<number | null>(null)
  const filter = ref<AttentionFilter>('new')
  const loading = ref(false)
  const error = ref('')
  const reading = ref<number | null>(null)
  let epoch = 0
  let lastCount = 0
  let countRequest: Promise<void> | null = null
  watch([principal, available], () => {
    epoch++
    unread.value = 0
    items.value = []
    nextBefore.value = null
    error.value = ''
    reading.value = null
    loading.value = false
    lastCount = 0
    countRequest = null
  }, { flush: 'sync' })
  async function refreshCount(force = false) {
    if (!available.value || !role.value) return
    if (countRequest) return countRequest
    if (!force && Date.now() - lastCount < 30_000) return
    const revision = epoch
    const request = (async () => {
      try {
        const result = await api.getAttentionUnread(role.value!)
        if (revision !== epoch) return
        if (Number.isSafeInteger(result.unread_count) && result.unread_count >= 0) unread.value = result.unread_count
        lastCount = Date.now()
      } catch { /* Keep the last confirmed count; listing exposes a retryable error. */ }
      finally { if (revision === epoch) countRequest = null }
    })()
    countRequest = request
    return request
  }
  async function load(more = false) {
    if (!available.value || !role.value || loading.value) return
    const revision = epoch
    loading.value = true
    error.value = ''
    try {
      const result = parseAttentionPage(await api.getAttentionEvents(role.value, {
        ...(filter.value === 'all' ? {} : { unread: filter.value === 'new' }),
        ...(more && nextBefore.value ? { before: nextBefore.value } : {}), limit: 30,
      }), role.value)
      if (revision !== epoch) return
      items.value = more ? [...items.value, ...result.items.filter(item => !items.value.some(existing => existing.id === item.id))] : result.items
      nextBefore.value = result.next_before
    } catch { if (revision === epoch) error.value = 'Не вдалося завантажити сповіщення. Спробуйте ще раз.' }
    finally { if (revision === epoch) loading.value = false }
  }
  async function markRead(item: AttentionEvent) {
    if (!available.value || !role.value || reading.value !== null) return false
    if (!item.unread) return true
    const revision = epoch
    reading.value = item.id
    error.value = ''
    try {
      await api.readAttentionEvent(role.value, item.id)
      if (revision !== epoch) return false
      items.value = items.value.map(existing => existing.id === item.id ? { ...existing, unread: false } : existing)
      unread.value = Math.max(0, unread.value - 1)
      await countRequest
      if (revision !== epoch) return false
      await refreshCount(true)
      return revision === epoch
    } catch {
      if (revision === epoch) error.value = 'Не вдалося позначити сповіщення переглянутим. Спробуйте ще раз.'
      return false
    } finally { if (revision === epoch) reading.value = null }
  }
  return { role, available, unread, items, nextBefore, filter, loading, error, reading, refreshCount, load, markRead }
})
