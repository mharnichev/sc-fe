import { ref, watch } from 'vue'
import type { Ref } from 'vue'

const maxPopupHeight = 240
const viewportGutter = 8

export function useCatalogPickerPopup(input: Readonly<Ref<HTMLInputElement | null>>, visible: Readonly<Ref<boolean>>) {
  const opensUp = ref(false)
  const maxHeight = ref(maxPopupHeight)

  watch(visible, (isVisible, _, onCleanup) => {
    if (!isVisible || !import.meta.client) return

    const viewport = window.visualViewport
    const updatePosition = () => {
      if (!input.value) return

      const { top, bottom } = input.value.getBoundingClientRect()
      const viewportTop = viewport?.offsetTop ?? 0
      const viewportHeight = viewport?.height ?? window.innerHeight
      const above = top - viewportTop - viewportGutter
      const below = viewportTop + viewportHeight - bottom - viewportGutter
      opensUp.value = below < maxPopupHeight && above > below
      maxHeight.value = Math.max(0, Math.min(maxPopupHeight, opensUp.value ? above : below))
    }
    const handleScroll = (event: Event) => {
      if (event.target instanceof Node && input.value?.parentElement?.contains(event.target)) return
      updatePosition()
    }

    updatePosition()
    window.addEventListener('scroll', handleScroll, { capture: true, passive: true })
    window.addEventListener('resize', updatePosition, { passive: true })
    viewport?.addEventListener('resize', updatePosition, { passive: true })
    viewport?.addEventListener('scroll', updatePosition, { passive: true })
    onCleanup(() => {
      window.removeEventListener('scroll', handleScroll, true)
      window.removeEventListener('resize', updatePosition)
      viewport?.removeEventListener('resize', updatePosition)
      viewport?.removeEventListener('scroll', updatePosition)
    })
  }, { flush: 'post' })

  return { opensUp, maxHeight }
}
