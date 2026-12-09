import type { AdminUser } from '~/composables/useBackofficeApi'
import type { PendingPrincipalChange, PrincipalChangeOutcome } from '~/types/principalChange'
import { runSessionBootstrap, runSessionRevalidation, runSessionTransition } from '@shared-utils'
import { broadcastBackofficeSessionChange } from '~/utils/sessionSync'
import { clearAdminSessionAccessLease, clearPendingAdminRefreshId, setAdminSessionAccessLease, updateAdminSessionServerTime } from '~/utils/sessionRefreshState'
import type { AdminAuthenticatedSessionResponse } from '~/types/sessionRenewal'

type LoginNextStep = 'authenticated' | 'totp_code' | 'totp_setup'

interface LoginActionResult {
  nextStep: LoginNextStep
  setupSecret?: string
  recoveryCodes?: string[]
}

type SessionStatus = 'checking' | 'authenticated' | 'anonymous' | 'offline'

const initPromises = new WeakMap<object, { revision: number, principalRevision: number, promise: Promise<void> }>()
const sessionTransitionOwner = () => useNuxtApp()

export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null as AdminUser | null,
    initialized: false,
    sessionRevision: 0,
    principalTransitionRevision: 0,
    principalCheckInProgress: false,
    pendingPrincipalChange: null as PendingPrincipalChange | null,
    initialSessionBootstrap: true,
    sessionStatus: 'checking' as SessionStatus,
  }),
  getters: {
    isAuthenticated: state => Boolean(state.user),
  },
  actions: {
    login(email: string, password: string): Promise<LoginActionResult> {
      return runSessionTransition(sessionTransitionOwner(), async () => {
      this.clearSession(false, true)
      const revision = this.sessionRevision
      const isCurrentSession = () => revision === this.sessionRevision
      const api = useBackofficeApi()

      try {
        const sessionMetadata = await api.createSession(email, password)
        if (!isCurrentSession()) throw new Error('Backoffice session changed')
        if (sessionMetadata.next_step === 'totp_code') return { nextStep: 'totp_code' }
        if (sessionMetadata.next_step === 'totp_setup') {
          const setup = await api.beginSessionTotpSetup()
          if (!isCurrentSession()) throw new Error('Backoffice session changed')
          return { nextStep: 'totp_setup', setupSecret: setup.secret }
        }
        if (sessionMetadata.next_step !== 'authenticated') throw new Error('Unexpected two-factor response')
        await this.completeLogin(sessionMetadata, isCurrentSession)
        return { nextStep: 'authenticated', recoveryCodes: sessionMetadata.recovery_codes ?? undefined }
      }
      catch (error) {
        if (isCurrentSession()) this.clearSession(false, true)
        throw error
      }
      })
    },
    async completeLogin(sessionMetadata: AdminAuthenticatedSessionResponse, isCurrentSession: () => boolean) {
      clearAdminSessionAccessLease()
      clearPendingAdminRefreshId()
      updateAdminSessionServerTime(sessionMetadata.server_time)

      const user = await useApi({ logoutOnUnauthorized: false, sessionTransitionHeld: true, allowUnboundSessionBootstrap: true })<AdminUser>('/backoffice/auth/me', { cache: 'no-store' })
      if (!isCurrentSession()) throw new Error('Backoffice session changed')

      this.user = user
      setAdminSessionAccessLease(user.id, sessionMetadata)
      this.sessionStatus = 'authenticated'
      this.initialized = true
      broadcastBackofficeSessionChange()
    },
    verifyTotp(code: string): Promise<LoginActionResult> {
      return runSessionTransition(sessionTransitionOwner(), async () => {
        const revision = this.sessionRevision
        const isCurrentSession = () => revision === this.sessionRevision
        const sessionMetadata = await useBackofficeApi().verifySessionTotp(code)
        if (!isCurrentSession()) throw new Error('Backoffice session changed')
        if (sessionMetadata.next_step !== 'authenticated') throw new Error('Unexpected two-factor response')
        await this.completeLogin(sessionMetadata, isCurrentSession)
        return { nextStep: 'authenticated', recoveryCodes: sessionMetadata.recovery_codes ?? undefined }
      })
    },
    requestTotpResetEmail() {
      return useBackofficeApi().requestSessionTotpResetEmail()
    },
    confirmTotpResetEmail(code: string): Promise<LoginActionResult> {
      return runSessionTransition(sessionTransitionOwner(), async () => {
        const revision = this.sessionRevision
        const isCurrentSession = () => revision === this.sessionRevision
        const api = useBackofficeApi()
        const sessionMetadata = await api.confirmSessionTotpResetEmail(code)
        if (!isCurrentSession()) throw new Error('Backoffice session changed')
        if (sessionMetadata.next_step === 'totp_setup') {
          const setup = await api.beginSessionTotpSetup()
          if (!isCurrentSession()) throw new Error('Backoffice session changed')
          return { nextStep: 'totp_setup', setupSecret: setup.secret }
        }
        if (sessionMetadata.next_step !== 'authenticated') throw new Error('Unexpected two-factor response')
        await this.completeLogin(sessionMetadata, isCurrentSession)
        return { nextStep: 'authenticated' }
      })
    },
    confirmOwnTotpSetup(code: string): Promise<LoginActionResult> {
      return runSessionTransition(sessionTransitionOwner(), async () => {
        const revision = this.sessionRevision
        const isCurrentSession = () => revision === this.sessionRevision
        const sessionMetadata = await useBackofficeApi().confirmOwnTotpSetup(code)
        if (!isCurrentSession()) throw new Error('Backoffice session changed')
        if (sessionMetadata.next_step !== 'authenticated') throw new Error('Unexpected two-factor response')
        await this.completeLogin(sessionMetadata, isCurrentSession)
        return { nextStep: 'authenticated', recoveryCodes: sessionMetadata.recovery_codes ?? undefined }
      })
    },
    disableOwnTotp(code: string): Promise<LoginActionResult> {
      return runSessionTransition(sessionTransitionOwner(), async () => {
        const revision = this.sessionRevision
        const isCurrentSession = () => this.sessionRevision === revision
        const sessionMetadata = await useBackofficeApi().disableOwnTotp(code)
        if (!isCurrentSession()) throw new Error('Backoffice session changed')
        if (sessionMetadata.next_step !== 'authenticated') throw new Error('Unexpected two-factor response')
        await this.completeLogin(sessionMetadata, isCurrentSession)
        return { nextStep: 'authenticated' }
      })
    },
    regenerateOwnRecoveryCodes(code: string): Promise<LoginActionResult> {
      return runSessionTransition(sessionTransitionOwner(), async () => {
        const revision = this.sessionRevision
        const isCurrentSession = () => this.sessionRevision === revision
        const sessionMetadata = await useBackofficeApi().regenerateOwnRecoveryCodes(code)
        if (!isCurrentSession()) throw new Error('Backoffice session changed')
        if (sessionMetadata.next_step !== 'authenticated') throw new Error('Unexpected two-factor response')
        await this.completeLogin(sessionMetadata, isCurrentSession)
        return { nextStep: 'authenticated', recoveryCodes: sessionMetadata.recovery_codes ?? undefined }
      })
    },
    confirmOwnTotpResetEmail(code: string): Promise<LoginActionResult> {
      return runSessionTransition(sessionTransitionOwner(), async () => {
        const revision = this.sessionRevision
        const isCurrentSession = () => this.sessionRevision === revision
        const result = await useBackofficeApi().confirmOwnTotpResetEmail(code)
        if (!isCurrentSession()) throw new Error('Backoffice session changed')
        if (result.requires_setup) {
          this.clearSession(true, true)
          return { nextStep: 'totp_setup' }
        }
        if (result.next_step !== 'authenticated') throw new Error('Unexpected two-factor response')
        await this.completeLogin(result, isCurrentSession)
        return { nextStep: 'authenticated', recoveryCodes: result.recovery_codes ?? undefined }
      })
    },
    confirmTotpSetup(code: string): Promise<LoginActionResult> {
      return runSessionTransition(sessionTransitionOwner(), async () => {
        const revision = this.sessionRevision
        const isCurrentSession = () => revision === this.sessionRevision
        const sessionMetadata = await useBackofficeApi().confirmSessionTotpSetup(code)
        if (!isCurrentSession()) throw new Error('Backoffice session changed')
        if (sessionMetadata.next_step !== 'authenticated') throw new Error('Unexpected two-factor response')
        await this.completeLogin(sessionMetadata, isCurrentSession)
        return { nextStep: 'authenticated', recoveryCodes: sessionMetadata.recovery_codes ?? undefined }
      })
    },
    init() {
      return runSessionRevalidation(sessionTransitionOwner(), false, externalChange => {
        if (this.initialized && this.sessionStatus !== 'offline' && !externalChange) return Promise.resolve()
        return this.performRevalidation(externalChange)
      })
    },
    async loadSession() {
      const existing = initPromises.get(this)
      if (existing?.revision === this.sessionRevision && existing.principalRevision === this.principalTransitionRevision) return existing.promise

      const revision = this.sessionRevision
      const principalRevision = this.principalTransitionRevision
      const initialAdminId = this.user?.id ?? null
      const initialBootstrap = this.initialSessionBootstrap
      let requestRevision = revision
      const isCurrentSession = () => revision === this.sessionRevision && principalRevision === this.principalTransitionRevision
      const promise = (async () => {
        try {
          const api = useBackofficeApi()
          const request = () => api.me()
          const user = this.user ? await request() : await runSessionBootstrap(this, request)
          if (!isCurrentSession()) return
          if (initialAdminId !== null && initialAdminId !== user.id) {
            this.finishPrincipalCheck(user.id)
            return
          }
          if (initialAdminId === null && !initialBootstrap) {
            this.finishPrincipalCheck(user.id)
            return
          }
          if (!this.user || this.user.id !== user.id) {
            this.sessionRevision++
            requestRevision = this.sessionRevision
          }
          this.user = user
          this.sessionStatus = 'authenticated'
          this.finishPrincipalCheck(user.id)
        }
        catch (cause: any) {
          if (!isCurrentSession()) return
          if (cause?.response?.status === 401 || cause?.response?.status === 403) {
            if (this.user || !initialBootstrap || this.pendingPrincipalChange) this.finishPrincipalCheck(null)
            else this.sessionStatus = 'anonymous'
          }
          else {
            this.sessionStatus = 'offline'
            if (this.user || !initialBootstrap || this.pendingPrincipalChange) {
              this.finishPrincipalCheck(this.pendingPrincipalChange?.principalId ?? null, 'Не вдалося перевірити поточний сеанс. Перевірте з’єднання та спробуйте ще раз.')
            }
          }
        }
        finally {
          this.initialSessionBootstrap = false
          if (this.sessionRevision === requestRevision && principalRevision === this.principalTransitionRevision) this.initialized = true
        }
      })()
      const trackedPromise = promise.finally(() => {
        if (initPromises.get(this)?.promise === trackedPromise) initPromises.delete(this)
      })

      initPromises.set(this, { revision, principalRevision, promise: trackedPromise })
      return trackedPromise
    },
    beginSessionRevalidation() {
      this.beginPrincipalCheck(true, true)
    },
    beginPrincipalCheck(requireConfirmation = false, force = false) {
      if (!this.principalCheckInProgress || force) {
        this.principalTransitionRevision++
        this.principalCheckInProgress = true
      }
      if (requireConfirmation || this.pendingPrincipalChange) {
        this.pendingPrincipalChange = {
          status: 'checking',
          principalId: this.pendingPrincipalChange?.principalId ?? null,
          error: '',
        }
      }
    },
    finishPrincipalCheck(principalId: number | null, error = '') {
      const currentId = this.user?.id ?? null
      this.principalCheckInProgress = false
      if (principalId === currentId && !error) {
        this.pendingPrincipalChange = null
        return
      }
      this.pendingPrincipalChange = {
        status: error ? 'error' : 'changed',
        principalId,
        error,
      }
    },
    revalidateSession() {
      return runSessionRevalidation(sessionTransitionOwner(), false, externalChange => this.performRevalidation(externalChange))
    },
    revalidateFromAnotherTab() {
      return runSessionRevalidation(sessionTransitionOwner(), true, externalChange => this.performRevalidation(externalChange))
    },
    handlePrincipalContextChanged() {
      return runSessionRevalidation(sessionTransitionOwner(), false, () => {
        this.beginPrincipalCheck(true, true)
        return this.loadSession()
      })
    },
    async performRevalidation(externalChange: boolean) {
      if (externalChange || this.user || this.initialized) this.beginPrincipalCheck(externalChange, externalChange)
      await this.loadSession()
    },
    async acceptPendingPrincipalChange(): Promise<PrincipalChangeOutcome> {
      const pending = this.pendingPrincipalChange
      if (!pending || pending.status !== 'changed') return 'retry'

      this.principalTransitionRevision++
      this.principalCheckInProgress = true
      this.pendingPrincipalChange = { ...pending, status: 'checking', error: '' }
      try {
        const principal = await runSessionTransition(sessionTransitionOwner(), async () => {
          try {
            return await useApi({ logoutOnUnauthorized: false, sessionTransitionHeld: true })<AdminUser>('/backoffice/auth/me', { cache: 'no-store' })
          }
          catch (cause: any) {
            if (cause?.response?.status === 401 || cause?.response?.status === 403) return null
            throw cause
          }
        })
        const principalId = principal?.id ?? null
        if (principalId !== pending.principalId) {
          this.finishPrincipalCheck(principalId, 'Сеанс змінився ще раз. Перевірте його перед переходом.')
          return 'retry'
        }
        if (principalId === (this.user?.id ?? null)) {
          this.sessionStatus = principal ? 'authenticated' : 'anonymous'
          this.principalCheckInProgress = false
          this.pendingPrincipalChange = null
          return 'unchanged'
        }
        clearAdminSessionAccessLease()
        this.finishPrincipalCheck(principalId)
        return 'changed'
      }
      catch {
        this.finishPrincipalCheck(pending.principalId, 'Не вдалося перевірити поточний сеанс. Перевірте з’єднання та спробуйте ще раз.')
        return 'retry'
      }
    },
    clearSession(notifyTabs = true, clearSharedMetadata = false) {
      clearAdminSessionAccessLease(clearSharedMetadata)
      clearPendingAdminRefreshId()
      this.sessionRevision++
      this.principalTransitionRevision++
      this.principalCheckInProgress = false
      this.pendingPrincipalChange = null
      this.initialSessionBootstrap = false
      this.user = null
      this.initialized = true
      this.sessionStatus = 'anonymous'
      if (notifyTabs) broadcastBackofficeSessionChange()
    },
    logout() {
      return runSessionTransition(sessionTransitionOwner(), async () => {
      const revision = this.sessionRevision
      try {
        await useBackofficeApi().deleteSession()
      }
      catch (cause: any) {
        if (revision !== this.sessionRevision) return
        if (cause?.response?.status === 401) {
          this.clearSession(true, true)
          return 'login' as const
        }
        this.sessionStatus = 'offline'
        throw cause
      }

      if (revision !== this.sessionRevision) return
      this.clearSession(true, true)
      return 'login' as const
      }).then(result => result === 'login' ? navigateTo('/login') : result)
    },
  },
})
