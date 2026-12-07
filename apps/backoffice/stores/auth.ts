import type { AdminUser } from '~/composables/useBackofficeApi'
import { runSessionBootstrap, runSessionRevalidation, runSessionTransition } from '@shared-utils'
import { broadcastBackofficeSessionChange } from '~/utils/sessionSync'

type SessionStatus = 'checking' | 'authenticated' | 'anonymous' | 'offline'

const initPromises = new WeakMap<object, { revision: number, promise: Promise<void> }>()

export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null as AdminUser | null,
    initialized: false,
    sessionRevision: 0,
    principalTransitionRevision: 0,
    initialSessionBootstrap: true,
    sessionStatus: 'checking' as SessionStatus,
  }),
  getters: {
    isAuthenticated: state => Boolean(state.user),
  },
  actions: {
    login(email: string, password: string) {
      return runSessionTransition(this, async () => {
      this.clearSession(false)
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
        broadcastBackofficeSessionChange()
      }
      catch (error) {
        if (isCurrentSession()) this.clearSession(false)
        throw error
      }
      })
    },
    init() {
      return runSessionRevalidation(this, false, externalChange => {
        if (this.initialized && this.sessionStatus !== 'offline' && !externalChange) return Promise.resolve()
        return this.performRevalidation(externalChange)
      })
    },
    async loadSession() {
      const existing = initPromises.get(this)
      if (existing?.revision === this.sessionRevision) return existing.promise

      const revision = this.sessionRevision
      let requestRevision = revision
      const isCurrentSession = () => revision === this.sessionRevision
      const promise = (async () => {
        try {
          const api = useBackofficeApi()
          const request = () => api.me()
          const user = this.user ? await request() : await runSessionBootstrap(this, request)
          if (!isCurrentSession()) return
          if (this.user?.id !== user.id) {
            this.sessionRevision++
            requestRevision = this.sessionRevision
          }
          this.user = user
          this.sessionStatus = 'authenticated'
        }
        catch (cause: any) {
          if (!isCurrentSession()) return
          if (cause?.response?.status === 401 || cause?.response?.status === 403) {
            const hadUser = Boolean(this.user)
            if (hadUser) {
              this.sessionRevision++
              this.principalTransitionRevision++
              requestRevision = this.sessionRevision
            }
            this.user = null
            this.sessionStatus = 'anonymous'
            if (hadUser) broadcastBackofficeSessionChange()
          }
          else {
            this.sessionStatus = 'offline'
          }
        }
        finally {
          this.initialSessionBootstrap = false
          if (this.sessionRevision === requestRevision) this.initialized = true
        }
      })()
      const trackedPromise = promise.finally(() => {
        if (initPromises.get(this)?.promise === trackedPromise) initPromises.delete(this)
      })

      initPromises.set(this, { revision, promise: trackedPromise })
      return trackedPromise
    },
    beginSessionRevalidation() {
      this.sessionRevision++
      this.principalTransitionRevision++
      this.initialSessionBootstrap = false
      this.user = null
      this.initialized = false
      this.sessionStatus = 'checking'
    },
    revalidateSession() {
      return runSessionRevalidation(this, false, externalChange => this.performRevalidation(externalChange))
    },
    revalidateFromAnotherTab() {
      return runSessionRevalidation(this, true, externalChange => this.performRevalidation(externalChange))
    },
    handlePrincipalContextChanged() {
      return runSessionRevalidation(this, false, () => {
        this.beginSessionRevalidation()
        return this.loadSession()
      })
    },
    async performRevalidation(externalChange: boolean) {
      const hadUser = Boolean(this.user)
      if (externalChange) this.beginSessionRevalidation()
      await this.loadSession()
      if (externalChange && hadUser && !this.user && this.sessionStatus === 'anonymous') broadcastBackofficeSessionChange()
    },
    clearSession(notifyTabs = true) {
      this.sessionRevision++
      this.principalTransitionRevision++
      this.initialSessionBootstrap = false
      this.user = null
      this.initialized = true
      this.sessionStatus = 'anonymous'
      if (notifyTabs) broadcastBackofficeSessionChange()
    },
    logout() {
      return runSessionTransition(this, async () => {
      const revision = this.sessionRevision
      try {
        await useBackofficeApi().deleteSession()
      }
      catch (cause: any) {
        if (revision !== this.sessionRevision) return
        if (cause?.response?.status === 401) {
          this.clearSession()
          return 'login' as const
        }
        this.sessionStatus = 'offline'
        throw cause
      }

      if (revision !== this.sessionRevision) return
      this.clearSession()
      return 'login' as const
      }).then(result => result === 'login' ? navigateTo('/login') : result)
    },
  },
})
