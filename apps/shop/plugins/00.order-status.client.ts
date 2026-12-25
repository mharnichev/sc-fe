export default defineNuxtPlugin({
  name: 'order-status-privacy', enforce: 'pre',
  setup() {
    const state = useState<string>('shop-status-capability', () => '')
    const carrier = window as Window & { __scOrderStatus?: string }
    if (window.location.pathname === '/shop/status') {
      const token = carrier.__scOrderStatus || window.location.hash.slice(1)
      window.history.replaceState(window.history.state, '', window.location.pathname)
      state.value = /^[A-Za-z0-9_-]{32}$/.test(token) ? token : ''
    }
    delete carrier.__scOrderStatus
    const remove = useRouter().beforeEach(to => {
      if (to.path !== '/shop/status') { state.value = ''; return }
      if (!to.hash && !Object.keys(to.query).length) return
      const token = to.hash.slice(1)
      if (to.hash) state.value = /^[A-Za-z0-9_-]{32}$/.test(token) ? token : ''
      return { path: to.path, query: {}, hash: '', replace: true }
    })
    if (import.meta.hot) import.meta.hot.dispose(remove)
  },
})
