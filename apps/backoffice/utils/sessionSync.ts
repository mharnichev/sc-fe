interface BackofficeSessionChangedMessage {
  type: 'backoffice-session-changed' | 'backoffice-session-renewed'
}

let sessionChannel: BroadcastChannel | null = null

const getSessionChannel = () => {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null
  if (sessionChannel) return sessionChannel

  try {
    sessionChannel = new BroadcastChannel('soulcuts-backoffice-session-v1')
  }
  catch {
    return null
  }

  return sessionChannel
}

const isSessionChangedMessage = (message: unknown): message is BackofficeSessionChangedMessage =>
  typeof message === 'object' && message !== null && 'type' in message
  && (message.type === 'backoffice-session-changed' || message.type === 'backoffice-session-renewed')

export const broadcastBackofficeSessionChange = () => {
  getSessionChannel()?.postMessage({ type: 'backoffice-session-changed' } satisfies BackofficeSessionChangedMessage)
}

export const broadcastBackofficeSessionRenewed = () => {
  getSessionChannel()?.postMessage({ type: 'backoffice-session-renewed' } satisfies BackofficeSessionChangedMessage)
}

export const listenForBackofficeSessionChanges = (listener: (type: BackofficeSessionChangedMessage['type']) => void) => {
  const channel = getSessionChannel()
  if (!channel) return () => {}

  const onMessage = (event: MessageEvent<unknown>) => {
    if (isSessionChangedMessage(event.data)) listener(event.data.type)
  }

  channel.addEventListener('message', onMessage)
  return () => channel.removeEventListener('message', onMessage)
}
