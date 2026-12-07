interface CustomerSessionChangedMessage {
  type: 'customer-session-changed' | 'customer-session-renewed'
}

let sessionChannel: BroadcastChannel | null = null

const getSessionChannel = () => {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null
  if (sessionChannel) return sessionChannel

  try {
    sessionChannel = new BroadcastChannel('soulcuts-shop-customer-session-v1')
  }
  catch {
    return null
  }

  return sessionChannel
}

const isSessionChangedMessage = (message: unknown): message is CustomerSessionChangedMessage =>
  typeof message === 'object' && message !== null && 'type' in message
  && (message.type === 'customer-session-changed' || message.type === 'customer-session-renewed')

export const broadcastCustomerSessionChange = () => {
  getSessionChannel()?.postMessage({ type: 'customer-session-changed' } satisfies CustomerSessionChangedMessage)
}

export const broadcastCustomerSessionRenewed = () => {
  getSessionChannel()?.postMessage({ type: 'customer-session-renewed' } satisfies CustomerSessionChangedMessage)
}

export const listenForCustomerSessionChanges = (listener: (type: CustomerSessionChangedMessage['type']) => void) => {
  const channel = getSessionChannel()
  if (!channel) return () => {}

  const onMessage = (event: MessageEvent<unknown>) => {
    if (isSessionChangedMessage(event.data)) listener(event.data.type)
  }

  channel.addEventListener('message', onMessage)
  return () => channel.removeEventListener('message', onMessage)
}
