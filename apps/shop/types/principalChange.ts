export interface PendingPrincipalChange {
  status: 'checking' | 'changed' | 'error'
  principalId: number | null
  error: string
}

export interface SessionRequestSnapshot {
  sessionRevision: number
  principalTransitionRevision: number
  principalId: number | null
  sessionCreation: boolean
}

export interface IsolatedBodyElementState {
  inert: boolean
  ariaHidden: string | null
}

export type PrincipalChangeOutcome = 'unchanged' | 'changed' | 'retry'
