import type {
  CustomerOtpRequestResponseDto,
  ShopCustomerDto,
} from '@shared-types'
import type { CustomerSessionResponseDto } from '~/types/customerAuth'
import type { PendingPrincipalChange, PrincipalChangeOutcome } from '~/types/principalChange'
import { runSessionBootstrap, runSessionRevalidation, runSessionTransition, runSessionTransitionWithContinuation, SessionTransitionLockUnavailableError, SessionTransitionLockTimeoutError } from '@shared-utils'
import { reportCommerceError } from '~/utils/commerceTelemetry'
import { broadcastCustomerSessionChange } from '~/utils/customerSessionSync'
import { clearCustomerSessionAccessLease, clearPendingCustomerRefreshId, setCustomerSessionAccessLease } from '~/utils/sessionRefreshState'

type SessionStatus = 'checking' | 'authenticated' | 'anonymous' | 'offline'

interface CustomerAuthState {
  customer: ShopCustomerDto | null
  loading: boolean
  logoutPending: boolean
  error: string
  sessionRevision: number
  principalTransitionRevision: number
  principalCheckInProgress: boolean
  pendingPrincipalChange: PendingPrincipalChange | null
  profileRevision: number
  initialSessionBootstrap: boolean
  sessionStatus: SessionStatus
}

type CustomerProfilePatch = Partial<Pick<ShopCustomerDto, 'email' | 'name' | 'surname' | 'birthday' | 'notes'>>

const currentCustomerSession = (state: CustomerAuthState) => {
  const { sessionRevision } = state
  const customerId = state.customer?.id
  return () => state.sessionRevision === sessionRevision && state.customer?.id === customerId
}

const captureCustomerSession = (state: CustomerAuthState) => {
  const isCurrentSession = currentCustomerSession(state)
  return () => {
    if (!isCurrentSession()) {
      throw Object.assign(new Error('Customer session changed. Sign in again.'), {
        name: 'ObsoleteCustomerSessionError', statusCode: 401,
      })
    }
  }
}

const sessionTransitionOwner = () => useNuxtApp()

const meRequests = new WeakMap<object, { revision: number, principalRevision: number, promise: Promise<ShopCustomerDto | null> }>()

export const useCustomerAuthStore = defineStore('customer-auth', {
  state: (): CustomerAuthState => ({
    customer: null,
    loading: false,
    logoutPending: false,
    error: '',
    sessionRevision: 0,
    principalTransitionRevision: 0,
    principalCheckInProgress: false,
    pendingPrincipalChange: null,
    profileRevision: 0,
    initialSessionBootstrap: true,
    sessionStatus: 'checking',
  }),
  getters: {
    isAuthenticated: state => Boolean(state.customer),
    displayName: state => {
      const name = [state.customer?.name, state.customer?.surname].filter(Boolean).join(' ').trim()
      return name || state.customer?.phone || 'Customer'
    },
  },
  actions: {
    captureSession() {
      return currentCustomerSession(this)
    },
    prepareAccountState(preserveGuest = false) {
      const scope = this.isAuthenticated ? `customer:${this.customer!.id}` : 'guest'
      useCartStore().prepareSession(scope, preserveGuest)
      useFavoritesStore().prepareSession(scope, preserveGuest)
    },
    setSession(response: CustomerSessionResponseDto) {
      clearCustomerSessionAccessLease(true)
      clearPendingCustomerRefreshId()
      setCustomerSessionAccessLease(response.customer.id, response)
      this.sessionRevision++
      this.principalTransitionRevision++
      this.principalCheckInProgress = false
      this.pendingPrincipalChange = null
      this.profileRevision++
      this.initialSessionBootstrap = false
      this.customer = response.customer
      this.loading = false
      this.logoutPending = false
      this.error = ''
      this.sessionStatus = 'authenticated'
      this.prepareAccountState(true)
      broadcastCustomerSessionChange()
    },
    async requestOtp(phone: string) {
      const isCurrentSession = this.captureSession()
      this.loading = true
      this.error = ''
      try {
        const api = useApi()
        return await api<CustomerOtpRequestResponseDto>('/public/customers/auth/request-otp', {
          method: 'POST',
          body: { phone },
        })
      }
      catch (error) {
        if (isCurrentSession()) {
          this.error = 'Could not send OTP code.'
          reportCommerceError('auth.otp_request_failed', error, { flow: 'auth' })
        }
        throw error
      }
      finally {
        if (isCurrentSession()) this.loading = false
      }
    },
    verifyOtp(phone: string, otpCode: string) {
      const isRequestSession = this.captureSession()
      this.loading = true
      this.error = ''
      let isCurrentSession = this.captureSession()
      return (async () => {
        try {
          const api = useApi()
          const response = await runSessionTransitionWithContinuation(sessionTransitionOwner(), async () => {
            if (!isRequestSession()) {
              throw Object.assign(new Error('Customer session changed. Sign in again.'), {
                name: 'ObsoleteCustomerSessionError', statusCode: 401,
              })
            }
            const assertCurrentSession = captureCustomerSession(this)
            const response = await api<CustomerSessionResponseDto>('/public/customers/auth/verify-session', {
              method: 'POST',
              body: { phone, otp_code: otpCode },
            })
            assertCurrentSession()
            this.setSession(response)
            isCurrentSession = this.captureSession()
            this.loading = true
            return response
          }, async () => {
            const assertAuthenticatedSession = captureCustomerSession(this)
            const cart = useCartStore()
            const favorites = useFavoritesStore()
            await Promise.allSettled([
              cart.syncFromServer(),
              favorites.mergeAnonymousIntoServer(),
            ])
            assertAuthenticatedSession()
          })
          return response
        }
        catch (error) {
          if (isCurrentSession()) {
            this.error = 'Could not verify OTP code.'
            reportCommerceError('auth.otp_verify_failed', error, { flow: 'auth' })
          }
          throw error
        }
        finally {
          if (isCurrentSession()) this.loading = false
        }
      })().catch((error: unknown) => {
        if (error instanceof SessionTransitionLockUnavailableError || error instanceof SessionTransitionLockTimeoutError) {
          this.loading = false
          this.error = error.message
        }
        throw error
      })
    },
    fetchMe() {
      return runSessionRevalidation(sessionTransitionOwner(), false, externalChange => this.performRevalidation(externalChange))
    },
    async performRevalidation(externalChange: boolean) {
      if (externalChange || this.customer || !this.initialSessionBootstrap) this.beginPrincipalCheck(externalChange, externalChange)
      return this.fetchMeDirect()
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
      const currentId = this.customer?.id ?? null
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
    async fetchMeDirect() {
      const existing = meRequests.get(this)
      if (existing?.revision === this.sessionRevision && existing.principalRevision === this.principalTransitionRevision) return existing.promise

      const initialRevision = this.sessionRevision
      const initialPrincipalRevision = this.principalTransitionRevision
      const initialProfileRevision = this.profileRevision
      const initialCustomerId = this.customer?.id ?? null
      const initialBootstrap = this.initialSessionBootstrap
      let requestRevision = initialRevision
      const assertInitialSession = captureCustomerSession(this)
      const assertInitialCheck = () => {
        assertInitialSession()
        if (this.principalTransitionRevision !== initialPrincipalRevision) {
          throw Object.assign(new Error('Customer session check superseded.'), { name: 'ObsoleteCustomerSessionError', statusCode: 401 })
        }
      }
      this.loading = true
      this.error = ''

      const promise = (async () => {
        try {
          const api = useApi()
          const request = () => api<ShopCustomerDto>('/public/customers/me', { cache: 'no-store', retry: 0, timeout: 5000 })
          const customer = this.customer ? await request() : await runSessionBootstrap(this, request)
          assertInitialCheck()

          if (initialCustomerId !== null && initialCustomerId !== customer.id) {
            this.finishPrincipalCheck(customer.id)
            return this.customer
          }

          if (initialCustomerId === null && !initialBootstrap) {
            this.finishPrincipalCheck(customer.id)
            return this.customer
          }

          if (!this.customer || this.customer.id !== customer.id) {
            this.sessionRevision++
            this.profileRevision++
            this.customer = customer
            this.sessionStatus = 'authenticated'
            this.prepareAccountState(true)
            requestRevision = this.sessionRevision

            const assertAuthenticatedSession = captureCustomerSession(this)
            await Promise.allSettled([
              useCartStore().syncFromServer(),
              useFavoritesStore().mergeAnonymousIntoServer(),
            ])
            assertAuthenticatedSession()
          }
          else {
            if (this.profileRevision === initialProfileRevision) this.customer = customer
            this.sessionStatus = 'authenticated'
            this.finishPrincipalCheck(customer.id)
          }

          return this.customer
        }
        catch (error: any) {
          if (error?.name === 'ObsoleteCustomerSessionError') throw error
          assertInitialCheck()
          if (error?.response?.status === 401 || error?.response?.status === 403 || error?.statusCode === 401 || error?.statusCode === 403) {
            if (this.customer || !initialBootstrap || this.pendingPrincipalChange) this.finishPrincipalCheck(null)
            else this.sessionStatus = 'anonymous'
          }
          else {
            this.sessionStatus = 'offline'
            if (this.customer || !initialBootstrap || this.pendingPrincipalChange) {
              this.finishPrincipalCheck(this.pendingPrincipalChange?.principalId ?? null, 'Не вдалося перевірити поточну сесію. Перевірте з’єднання та спробуйте ще раз.')
            }
          }
          throw error
        }
        finally {
          this.initialSessionBootstrap = false
          if (this.sessionRevision === requestRevision && this.principalTransitionRevision === initialPrincipalRevision) this.loading = false
        }
      })()
      const trackedPromise = promise.finally(() => {
        if (meRequests.get(this)?.promise === trackedPromise) meRequests.delete(this)
      })
      meRequests.set(this, { revision: initialRevision, principalRevision: initialPrincipalRevision, promise: trackedPromise })
      return trackedPromise
    },
    beginSessionRevalidation() {
      this.beginPrincipalCheck(true, true)
    },
    revalidateSession() {
      return runSessionRevalidation(sessionTransitionOwner(), false, externalChange => this.performRevalidation(externalChange))
    },
    revalidateFromAnotherTab() {
      return runSessionRevalidation(sessionTransitionOwner(), true, async externalChange => {
        const hadCustomer = Boolean(this.customer)
        try {
          return await this.performRevalidation(externalChange)
        }
        catch (error) {
          if (hadCustomer && this.sessionStatus === 'anonymous') this.clearSession(false)
          throw error
        }
      })
    },
    handlePrincipalContextChanged() {
      return runSessionRevalidation(sessionTransitionOwner(), false, () => {
        this.beginPrincipalCheck(true, true)
        return this.fetchMeDirect()
      })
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
            return await useApi({ logoutOnUnauthorized: false, sessionTransitionHeld: true })<ShopCustomerDto>('/public/customers/me', { cache: 'no-store', retry: 0, timeout: 5000 })
          }
          catch (error: any) {
            if (error?.response?.status === 401 || error?.response?.status === 403 || error?.statusCode === 401 || error?.statusCode === 403) return null
            throw error
          }
        })
        const principalId = principal?.id ?? null
        if (principalId !== pending.principalId) {
          this.finishPrincipalCheck(principalId, 'Сесія змінилася ще раз. Перевірте її перед переходом.')
          return 'retry'
        }
        if (principalId === (this.customer?.id ?? null)) {
          this.sessionStatus = principal ? 'authenticated' : 'anonymous'
          this.principalCheckInProgress = false
          this.pendingPrincipalChange = null
          return 'unchanged'
        }
        clearCustomerSessionAccessLease()
        this.finishPrincipalCheck(principalId)
        return 'changed'
      }
      catch {
        this.finishPrincipalCheck(pending.principalId, 'Не вдалося перевірити поточну сесію. Перевірте з’єднання та спробуйте ще раз.')
        return 'retry'
      }
    },
    async updateProfile(body: CustomerProfilePatch) {
      const assertCurrentSession = captureCustomerSession(this)
      const api = useApi()
      const { email, name, surname, birthday, notes } = body
      const customer = await api<ShopCustomerDto>('/public/customers/me', {
        method: 'PATCH',
        body: { email, name, surname, birthday, notes },
        cache: 'no-store',
      }).finally(assertCurrentSession)
      assertCurrentSession()
      this.profileRevision++
      this.customer = customer
      return this.customer
    },
    async requestPhoneChange(phone: string) {
      const assertCurrentSession = captureCustomerSession(this)
      const isCurrentSession = this.captureSession()
      const response = await useApi()<CustomerOtpRequestResponseDto>('/public/customers/me/phone-change/request-otp', {
        method: 'POST',
        body: { phone },
      }).catch((error: unknown) => {
        if (isCurrentSession()) reportCommerceError('auth.phone_change_request_failed', error, { flow: 'auth' })
        throw error
      }).finally(assertCurrentSession)
      assertCurrentSession()
      return response
    },
    async confirmPhoneChange(phone: string, otpCode: string) {
      const assertCurrentSession = captureCustomerSession(this)
      const isCurrentSession = this.captureSession()
      const customer = await runSessionTransition(sessionTransitionOwner(), async () => {
        const customer = await useApi({ sessionTransitionHeld: true })<ShopCustomerDto>('/public/customers/me/phone-change/confirm', {
          method: 'POST',
          body: { phone, otp_code: otpCode },
          cache: 'no-store',
        })
        assertCurrentSession()
        if (customer.id !== this.customer?.id) {
          throw Object.assign(new Error('Customer session changed. Sign in again.'), {
            name: 'ObsoleteCustomerSessionError', statusCode: 401,
          })
        }
        this.profileRevision++
        this.customer = customer
        return customer
      }).catch((error: unknown) => {
        if (isCurrentSession()) reportCommerceError('auth.phone_change_confirm_failed', error, { flow: 'auth' })
        throw error
      }).finally(assertCurrentSession)
      assertCurrentSession()
      return customer
    },
    clearSession(notifyTabs = true, clearSharedMetadata = false) {
      clearCustomerSessionAccessLease(clearSharedMetadata)
      clearPendingCustomerRefreshId()
      this.sessionRevision++
      this.principalTransitionRevision++
      this.principalCheckInProgress = false
      this.pendingPrincipalChange = null
      this.profileRevision++
      this.initialSessionBootstrap = false
      this.customer = null
      this.loading = false
      this.logoutPending = false
      this.error = ''
      this.sessionStatus = 'anonymous'
      this.prepareAccountState()
      if (notifyTabs) broadcastCustomerSessionChange()
    },
    logout() {
      return runSessionTransition(sessionTransitionOwner(), async () => {
      const revision = this.sessionRevision
      const isCurrentSession = () => revision === this.sessionRevision
      this.logoutPending = true
      this.error = ''

      try {
        await useApi()('/public/customers/auth/logout', { method: 'POST', cache: 'no-store' })
      }
      catch (error: any) {
        if (!isCurrentSession()) {
          throw Object.assign(new Error('Customer session changed. Sign in again.'), {
            name: 'ObsoleteCustomerSessionError', statusCode: 401,
          })
        }
        if (error?.response?.status === 401 || error?.statusCode === 401) {
          this.clearSession(true, true)
          return
        }
        this.logoutPending = false
        this.sessionStatus = 'offline'
        this.error = 'Не вдалося завершити сесію. Перевірте з’єднання та спробуйте ще раз.'
        reportCommerceError('auth.logout_failed', error, { flow: 'auth' })
        throw error
      }

      if (isCurrentSession()) this.clearSession(true, true)
      }).catch((error: unknown) => {
        if (error instanceof SessionTransitionLockUnavailableError || error instanceof SessionTransitionLockTimeoutError) {
          this.logoutPending = false
          this.error = error.message
        }
        throw error
      })
    },
  },
})
