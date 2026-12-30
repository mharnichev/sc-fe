export default defineNuxtPlugin((nuxtApp) => {
  const shopAsset = useShopAsset()
  const staticIcon = shopAsset('/favicon-96x96.png')
  const favicon = ref(staticIcon)
  const staticLinks = [
    { key: 'sc-ico', rel: 'icon', type: 'image/x-icon', href: shopAsset('/favicon.ico'), sizes: '16x16 32x32 48x48 64x64 128x128 256x256' },
    { key: 'sc-tab', rel: 'icon', type: 'image/png', href: staticIcon, sizes: '96x96' },
    { key: 'sc-svg', rel: 'icon', type: 'image/svg+xml', href: shopAsset('/favicon.svg'), sizes: 'any' },
  ] as const
  const touchIcon = { key: 'sc-touch', rel: 'apple-touch-icon', href: shopAsset('/apple-touch-icon.png'), sizes: '180x180' } as const
  useHead(() => ({
    link: favicon.value === staticIcon
      ? [...staticLinks, touchIcon]
      : [{ key: 'sc-tab', rel: 'icon', type: 'image/png', href: favicon.value, sizes: '32x32' }, touchIcon],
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
