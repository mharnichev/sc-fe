import type { AdminUser } from '~/composables/useBackofficeApi'

type SessionStatus = 'checking' | 'authenticated' | 'anonymous' | 'offline'

const initPromises = new WeakMap<object, Promise<void>>()

export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null as AdminUser | null,
    initialized: false,
    sessionRevision: 0,
    sessionStatus: 'checking' as SessionStatus,
  }),
  getters: {
    isAuthenticated: state => Boolean(state.user),
  },
  actions: {
    async login(email: string, password: string) {
      this.clearSession()
      const revision = this.sessionRevision
      const isCurrentSession = () => revision === this.sessionRevision
      const api = useBackofficeApi()

      try {
        await api.createSession(email, password)
        if (!isCurrentSession()) throw new Error('Backoffice session changed')

        const user = await api.me()
        if (!isCurrentSession()) throw new Error('Backoffice session changed')

        this.user = user
        this.sessionStatus = 'authenticated'
        this.initialized = true
      }
      catch (error) {
        if (isCurrentSession()) this.clearSession()
        throw error
      }
    },
    async init() {
      if (this.initialized && this.sessionStatus !== 'offline') return
      const existing = initPromises.get(this)
      if (existing) return existing

      const revision = this.sessionRevision
      const isCurrentSession = () => revision === this.sessionRevision
      const promise = (async () => {
        try {
          const user = await useBackofficeApi().me()
          if (!isCurrentSession()) return
          this.user = user
          this.sessionStatus = 'authenticated'
        }
        catch (cause: any) {
          if (!isCurrentSession()) return
          if (cause?.response?.status === 401 || cause?.response?.status === 403) {
            this.user = null
            this.sessionStatus = 'anonymous'
          }
          else {
            this.sessionStatus = 'offline'
          }
        }
        finally {
          if (isCurrentSession()) this.initialized = true
        }
      })()
      const trackedPromise = promise.finally(() => {
        if (initPromises.get(this) === trackedPromise) initPromises.delete(this)
      })

      initPromises.set(this, trackedPromise)
      return trackedPromise
    },
    clearSession() {
      this.sessionRevision++
      this.user = null
      this.initialized = true
      this.sessionStatus = 'anonymous'
    },
    async logout() {
      const revision = this.sessionRevision
      try {
        await useBackofficeApi().deleteSession()
      }
      catch (cause: any) {
        if (revision !== this.sessionRevision) return
        if (cause?.response?.status === 401) {
          this.clearSession()
          return navigateTo('/login')
        }
        this.sessionStatus = 'offline'
        throw cause
      }

      if (revision !== this.sessionRevision) return
      this.clearSession()
      return navigateTo('/login')
    },
  },
})
