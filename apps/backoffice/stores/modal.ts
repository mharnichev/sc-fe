import { modalIdentity, type ModalInput, type ModalKey, type ModalProgress, type ModalProgressHandler, type ModalResult } from '~/utils/modal-registry'

interface ModalEntry {
  id: number
  closing?: boolean
  key: ModalKey
  identity: string | number
  props: ModalInput<ModalKey>
}

export const useModalStore = defineStore('modal', () => {
  const stack = shallowRef<ModalEntry[]>([])
  const pending = new Map<number, {
    resolve: (value?: unknown) => void
    onProgress?: ModalProgressHandler<ModalKey>
    mounted?: boolean
    beforeResolve?: () => Promise<boolean>
    resolving?: boolean
  }>()
  let sequence = 0

  function markMounted(id: number) {
    const request = pending.get(id)
    if (request) request.mounted = true
  }

  function finalize(id: number) {
    stack.value = stack.value.filter(entry => entry.id !== id)
  }

  function progress(id: number, value: ModalProgress<ModalKey>) {
    pending.get(id)?.onProgress?.(value)
  }

  function open<K extends ModalKey>(
    key: K,
    props: ModalInput<K>,
    options: {
      onProgress?: ModalProgressHandler<K>
      beforeResolve?: () => Promise<boolean>
      signal?: AbortSignal
    } = {},
  ) {
    const { onProgress, beforeResolve, signal } = options
    const identity = modalIdentity[key](props)
    if (signal?.aborted || stack.value.some(entry => !entry.closing && entry.key === key && entry.identity === identity)) {
      return Promise.resolve(undefined)
    }
    const id = ++sequence
    return new Promise<ModalResult<K> | undefined>((resolve) => {
      const cancel = () => close(id)
      signal?.addEventListener('abort', cancel, { once: true })
      pending.set(id, {
        onProgress: value => onProgress?.(value as ModalProgress<K>),
        beforeResolve,
        resolve(value) {
          signal?.removeEventListener('abort', cancel)
          resolve(value as ModalResult<K> | undefined)
        },
      })
      stack.value = [...stack.value, { id, key, identity, props }]
    })
  }

  function close(id = stack.value.findLast(entry => !entry.closing)?.id) {
    if (id !== undefined) resolve(id)
  }

  async function resolve(id: number, result?: ModalResult<ModalKey>) {
    const request = pending.get(id)
    if (!request) return
    if (result !== undefined && request.beforeResolve) {
      if (request.resolving) return
      request.resolving = true
      try {
        if (!await request.beforeResolve() || !pending.has(id)) return
      } finally {
        request.resolving = false
      }
    }
    pending.delete(id)
    request.resolve(result)
    if (!request.mounted) return finalize(id)
    stack.value = stack.value.map(entry => entry.id === id ? { ...entry, closing: true } : entry)
  }

  function closeAll() {
    for (const request of pending.values()) request.resolve()
    pending.clear()
    stack.value = []
  }

  onScopeDispose(closeAll)
  return { stack, open, resolve, close, closeAll, markMounted, finalize, progress }
})
