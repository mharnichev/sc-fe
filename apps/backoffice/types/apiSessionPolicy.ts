export interface ApiSessionPolicy {
  logoutOnUnauthorized?: boolean
  revalidateOnPrincipalConflict?: boolean
  sessionTransitionHeld?: boolean
  allowUnboundSessionBootstrap?: boolean
}

export interface ApiRequestSessionContext {
  path: string
  method: string
  principalId: number | null
  expectedPrincipalId: number | null
  sessionRevision: number
  principalTransitionRevision: number
  unboundSessionBootstrap: boolean
  principalProbe: boolean
  sessionRequest: boolean
  transitionRequest: boolean
}

export interface ApiErrorDetail {
  code?: string
}

export interface ApiErrorEnvelope {
  detail?: string | ApiErrorDetail
}

export interface ApiFetchFailure {
  statusCode?: number
  response?: { status?: number, _data?: ApiErrorEnvelope }
  data?: ApiErrorEnvelope
}
