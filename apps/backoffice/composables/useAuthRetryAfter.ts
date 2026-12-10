export function useAuthRetryAfter() {
  const deadline = ref(0)
  const seconds = ref(0)
  let timer: ReturnType<typeof setTimeout> | undefined

  function update() {
    seconds.value = Math.max(0, Math.ceil((deadline.value - Date.now()) / 1000))
    if (seconds.value) timer = setTimeout(update, 1000)
  }

  function handleRateLimit(cause: unknown) {
    const response = (cause as { response?: Response } | null)?.response
    if (response?.status !== 429) return false

    const header = response.headers.get('Retry-After')?.trim() ?? ''
    const now = Date.now()
    const until = /^\d+$/.test(header) ? now + Number(header) * 1000 : Date.parse(header)
    deadline.value = Number.isFinite(until) ? Math.max(now + 1000, until) : now + 60_000
    clearTimeout(timer)
    update()
    return true
  }

  onBeforeUnmount(() => clearTimeout(timer))

  return {
    handleRateLimit,
    retrySeconds: readonly(seconds),
    isCoolingDown: () => Date.now() < deadline.value,
  }
}
