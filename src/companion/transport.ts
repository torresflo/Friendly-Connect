/**
 * The seam between the companion code and an actual WebSocket.
 *
 * Everything above this interface - the host hook, the device app - takes a
 * `Transport` and never mentions `WebSocket`. That is what lets the whole
 * feature be tested with no socket, no timers and no global stubbing: the
 * tests pass a fake that records what was sent and pushes frames back.
 */

export type TransportStatus = 'open' | 'closed' | 'error'

export type Transport = {
  send(frame: unknown): void
  close(): void
  /** Returns an unsubscribe function. */
  onFrame(listener: (frame: unknown) => void): () => void
  onStatus(listener: (status: TransportStatus) => void): () => void
}

/** Fans one event out to a set of listeners, ignoring any that throw. */
function emitter<T>() {
  const listeners = new Set<(value: T) => void>()
  return {
    add(listener: (value: T) => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    emit(value: T) {
      for (const listener of [...listeners]) {
        try {
          listener(value)
        } catch {
          // A broken listener must not take the socket down with it.
        }
      }
    },
    clear() {
      listeners.clear()
    },
  }
}

export function webSocketTransport(url: string): Transport {
  const frames = emitter<unknown>()
  const statuses = emitter<TransportStatus>()

  let socket: WebSocket | null = null
  try {
    socket = new WebSocket(url)
  } catch {
    // A malformed URL, or no WebSocket at all. Report it and stay inert rather
    // than throwing into a render.
    queueMicrotask(() => statuses.emit('error'))
  }

  if (socket) {
    socket.addEventListener('open', () => statuses.emit('open'))
    socket.addEventListener('error', () => statuses.emit('error'))
    socket.addEventListener('close', () => statuses.emit('closed'))
    socket.addEventListener('message', (event: MessageEvent) => {
      if (typeof event.data !== 'string') return
      try {
        frames.emit(JSON.parse(event.data))
      } catch {
        // Not our JSON. Nothing useful to do with it.
      }
    })
  }

  return {
    send(frame) {
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(frame))
      }
    },
    close() {
      frames.clear()
      statuses.clear()
      socket?.close()
      socket = null
    },
    onFrame: frames.add,
    onStatus: statuses.add,
  }
}

/**
 * Reconnection delay, growing to a ceiling and jittered so two devices that
 * dropped together do not come back in lockstep.
 */
export function backoffDelay(attempt: number): number {
  const base = Math.min(500 * 2 ** attempt, 8000)
  return Math.round(base * (0.7 + Math.random() * 0.6))
}
