import type {
  CustomerOtpRequestResponseDto,
  ShopCustomerDto,
} from '@shared-types'
import type { CustomerSessionResponseDto } from '~/types/customerAuth'
import { runSessionBootstrap, runSessionRevalidation, runSessionTransition, SessionTransitionLockUnavailableError, SessionTransitionLockTimeoutError } from '@shared-utils'
import { reportCommerceError } from '~/utils/commerceTelemetry'
import { broadcastCustomerSessionChange } from '~/utils/customerSessionSync'

type SessionStatus = 'checking' | 'authenticated' | 'anonymous' | 'offline'

interface CustomerAuthState {
  customer: ShopCustomerDto | null
  loading: boolean
  logoutPending: boolean
  error: string
  sessionRevision: number
  principalTransitionRevision: number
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

const meRequests = new WeakMap<object, { revision: number, promise: Promise<ShopCustomerDto | null> }>()

export const useCustomerAuthStore = defineStore('customer-auth', {
  state: (): CustomerAuthState => ({
    customer: null,
    loading: false,
    logoutPending: false,
    error: '',
    sessionRevision: 0,
    principalTransitionRevision: 0,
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
      this.sessionRevision++
      this.principalTransitionRevision++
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
      return runSessionTransition(this, async () => {
      if (!isRequestSession()) {
        throw Object.assign(new Error('Customer session changed. Sign in again.'), {
          name: 'ObsoleteCustomerSessionError', statusCode: 401,
        })
      }
      let isCurrentSession = this.captureSession()
      const assertCurrentSession = captureCustomerSession(this)
      this.loading = true
      this.error = ''
      try {
        const api = useApi()
        const response = await api<CustomerSessionResponseDto>('/public/customers/auth/verify-session', {
          method: 'POST',
          body: { phone, otp_code: otpCode },
        })
        assertCurrentSession()
        this.setSession(response)
        isCurrentSession = this.captureSession()
        const assertAuthenticatedSession = captureCustomerSession(this)
        this.loading = true

        const cart = useCartStore()
        const favorites = useFavoritesStore()
        await Promise.allSettled([
          cart.mergeAnonymousIntoServer(),
          favorites.mergeAnonymousIntoServer(),
        ])
        assertAuthenticatedSession()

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
      }).catch((error: unknown) => {
        if (error instanceof SessionTransitionLockUnavailableError || error instanceof SessionTransitionLockTimeoutError) {
          this.loading = false
          this.error = error.message
        }
        throw error
      })
    },
    fetchMe() {
      return runSessionRevalidation(this, false, externalChange => this.performRevalidation(externalChange))
    },
    async performRevalidation(externalChange: boolean) {
      if (externalChange) this.beginSessionRevalidation()
      return this.fetchMeDirect()
    },
    async fetchMeDirect() {
      const existing = meRequests.get(this)
      if (existing?.revision === this.sessionRevision) return existing.promise

      const initialRevision = this.sessionRevision
      const initialProfileRevision = this.profileRevision
      let requestRevision = initialRevision
      const assertInitialSession = captureCustomerSession(this)
      this.loading = true
      this.error = ''

      const promise = (async () => {
        try {
          const api = useApi()
          const request = () => api<ShopCustomerDto>('/public/customers/me', { cache: 'no-store', retry: 0, timeout: 5000 })
          const customer = this.customer ? await request() : await runSessionBootstrap(this, request)
          assertInitialSession()

          if (!this.customer || this.customer.id !== customer.id) {
            this.sessionRevision++
            this.profileRevision++
            this.customer = customer
            this.sessionStatus = 'authenticated'
            this.prepareAccountState(true)
            requestRevision = this.sessionRevision

            const assertAuthenticatedSession = captureCustomerSession(this)
            await Promise.allSettled([
              useCartStore().mergeAnonymousIntoServer(),
              useFavoritesStore().mergeAnonymousIntoServer(),
            ])
            assertAuthenticatedSession()
          }
          else {
            if (this.profileRevision === initialProfileRevision) this.customer = customer
            this.sessionStatus = 'authenticated'
          }

          return this.customer
        }
        catch (error: any) {
          if (error?.name === 'ObsoleteCustomerSessionError') throw error
          assertInitialSession()
          if (error?.response?.status === 401 || error?.response?.status === 403 || error?.statusCode === 401 || error?.statusCode === 403) {
            if (this.customer) this.clearSession()
            else this.sessionStatus = 'anonymous'
          }
          else {
            this.sessionStatus = 'offline'
          }
          throw error
        }
        finally {
          this.initialSessionBootstrap = false
          if (this.sessionRevision === requestRevision) this.loading = false
        }
      })()
      const trackedPromise = promise.finally(() => {
        if (meRequests.get(this)?.promise === trackedPromise) meRequests.delete(this)
      })
      meRequests.set(this, { revision: initialRevision, promise: trackedPromise })
      return trackedPromise
    },
    beginSessionRevalidation() {
      this.sessionRevision++
      this.principalTransitionRevision++
      this.profileRevision++
      this.initialSessionBootstrap = false
      this.customer = null
      this.loading = false
      this.logoutPending = false
      this.error = ''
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
        return this.fetchMeDirect()
      })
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
      const customer = await useApi()<ShopCustomerDto>('/public/customers/me/phone-change/confirm', {
        method: 'POST',
        body: { phone, otp_code: otpCode },
        cache: 'no-store',
      }).catch((error: unknown) => {
        if (isCurrentSession()) reportCommerceError('auth.phone_change_confirm_failed', error, { flow: 'auth' })
        throw error
      }).finally(assertCurrentSession)
      assertCurrentSession()
      // The backend keeps the cookie session; phone confirmation returns only the customer.
      this.profileRevision++
      this.customer = customer
      return customer
    },
    clearSession(notifyTabs = true) {
      this.sessionRevision++
      this.principalTransitionRevision++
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
      return runSessionTransition(this, async () => {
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
          this.clearSession()
          return
        }
        this.logoutPending = false
        this.sessionStatus = 'offline'
        this.error = 'Не вдалося завершити сесію. Перевірте з’єднання та спробуйте ще раз.'
        reportCommerceError('auth.logout_failed', error, { flow: 'auth' })
        throw error
      }

      if (isCurrentSession()) this.clearSession()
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
