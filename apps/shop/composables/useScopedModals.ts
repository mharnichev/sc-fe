import type { InjectionKey, VNode } from 'vue'

// Keep page slots, private tokens and payment callbacks out of the SSR payload.
const key: InjectionKey<Map<string, VNode>> = Symbol('scoped-modals')

export function provideScopedModals() {
  provide(key, shallowReactive(new Map<string, VNode>()))
}

export function useScopedModals() {
  const entries = inject(key)
  if (!entries) throw new Error('Missing application modal provider')
  return entries
}
