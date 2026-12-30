import staticIcon from '../assets/favicon-96x96.png'

export default defineNuxtPlugin((nuxtApp) => {
  const favicon = ref(staticIcon)
  useHead(() => ({
    link: [{ key: 'sc-tab', rel: 'icon', type: 'image/png', href: favicon.value, sizes: favicon.value === staticIcon ? '96x96' : '32x32' }],
  }))

  if (import.meta.server) return
  const FRAME_COUNT = 36
  const FRAME_MS = 160
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let timer: number | undefined
  let frames: string[] = []
  let disposed = false
  let frame = 0

  const stop = () => {
    window.clearInterval(timer)
    timer = undefined
    frame = 0
    favicon.value = staticIcon
  }

  const sync = () => {
    stop()
    if (disposed || document.hidden || motion.matches || !frames.length) return
    timer = window.setInterval(() => {
      frame = (frame + 1) % frames.length
      favicon.value = frames[frame]!
    }, FRAME_MS)
  }

  const cleanup = () => {
    disposed = true
    stop()
    document.removeEventListener('visibilitychange', sync)
    motion.removeEventListener('change', sync)
  }
  nuxtApp.vueApp.onUnmount(cleanup)
  if (import.meta.hot) import.meta.hot.dispose(cleanup)

  onNuxtReady(() => {
    if (disposed) return
    const image = new Image()
    image.onload = () => {
      if (disposed) return
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 32
      const context = canvas.getContext('2d')
      if (!context) return
      frames = Array.from({ length: FRAME_COUNT }, (_, index) => {
        context.clearRect(0, 0, 32, 32)
        context.save()
        context.translate(16, 16)
        context.rotate(index * Math.PI * 2 / FRAME_COUNT)
        context.drawImage(image, -16, -16, 32, 32)
        context.restore()
        return canvas.toDataURL('image/png')
      })
      document.addEventListener('visibilitychange', sync)
      motion.addEventListener('change', sync)
      sync()
    }
    image.src = staticIcon
  })
})
