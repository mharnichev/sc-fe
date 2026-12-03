export default defineNuxtPlugin({
  name: 'master-invitation',
  order: -100,
  setup() {
    function removeLegacyInvitation() {
      if (!/^\/register\/?$/i.test(window.location.pathname)) return
      const fragment = new URLSearchParams(window.location.hash.slice(1))
      if (!fragment.has('invite')) return

      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
    }

    removeLegacyInvitation()
    window.addEventListener('popstate', removeLegacyInvitation)
    window.addEventListener('hashchange', removeLegacyInvitation)
  },
})
