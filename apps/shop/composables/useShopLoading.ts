const SKELETON_DELAY_MS = 150

// Nuxt keeps the previous page mounted while setup awaits. AsyncData refs
// remain reactive if the deadline wins and the new page renders placeholders.
export async function waitForShopData<T extends PromiseLike<unknown>[]>(requests: [...T]): Promise<T> {
  const ready = Promise.all(requests)
  if (import.meta.server || useNuxtApp().isHydrating) {
    await ready
    return requests
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([ready, new Promise<void>(resolve => {
      timer = setTimeout(resolve, SKELETON_DELAY_MS)
    })])
  } finally {
    clearTimeout(timer)
  }
  return requests
}

// For updates within an already mounted page, keep existing content briefly.
export function useDelayedSkeleton(pending: () => boolean, initialWaitComplete = false) {
  const visible = ref(initialWaitComplete && pending())
  if (import.meta.client) {
    watch(pending, (loading, _, onCleanup) => {
      if (!loading) {
        visible.value = false
        return
      }
      const timer = setTimeout(() => { visible.value = true }, SKELETON_DELAY_MS)
      onCleanup(() => clearTimeout(timer))
    }, { immediate: !initialWaitComplete })
  }
  return visible
}
