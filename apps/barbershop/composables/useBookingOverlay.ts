import type { Ref } from 'vue'
import { acquireBodyScrollLock, releaseBodyScrollLock } from '~/utils/bodyScrollLock'

export function useBookingOverlay(open: Ref<boolean>) {
  const close = () => { open.value = false }
  const handleKeydown = (event: KeyboardEvent) => {
    if (!event.defaultPrevented && event.key === 'Escape') close()
  }
  watch(open, (visible, _, onCleanup) => {
    if (!visible) return
    const lock = acquireBodyScrollLock()
    window.addEventListener('keydown', handleKeydown)
    onCleanup(() => {
      window.removeEventListener('keydown', handleKeydown)
      releaseBodyScrollLock(lock)
    })
  }, { immediate: true })

  const updateOverlayCloseCursor = (event: PointerEvent) => {
    const overlay = event.currentTarget
    if (!(overlay instanceof HTMLElement)) return
    overlay.style.setProperty('--overlay-close-cursor-x', event.clientX + 'px')
    overlay.style.setProperty('--overlay-close-cursor-y', event.clientY + 'px')
  }
  return { close, updateOverlayCloseCursor }
}
