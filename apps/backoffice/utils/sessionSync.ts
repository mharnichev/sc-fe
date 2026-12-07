interface BackofficeSessionChangedMessage {
  type: 'backoffice-session-changed'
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
  typeof message === 'object' && message !== null && 'type' in message && message.type === 'backoffice-session-changed'

export const broadcastBackofficeSessionChange = () => {
  getSessionChannel()?.postMessage({ type: 'backoffice-session-changed' } satisfies BackofficeSessionChangedMessage)
}

export const listenForBackofficeSessionChanges = (listener: () => void) => {
  const channel = getSessionChannel()
  if (!channel) return () => {}

  const onMessage = (event: MessageEvent<unknown>) => {
    if (isSessionChangedMessage(event.data)) listener()
  }

  channel.addEventListener('message', onMessage)
  return () => channel.removeEventListener('message', onMessage)
}
