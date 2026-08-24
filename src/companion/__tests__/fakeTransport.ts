import type { Transport, TransportStatus } from '../transport'

/**
 * A transport that never touches the network.
 *
 * This is the whole reason `Transport` exists: the device app can be driven
 * end to end - handshake, snapshots, taps, rejections - with no socket, no
 * timers and no global stubbing. `sent` is what the device tried to say;
 * `push` is what the host says back.
 *
 * It lives in `__tests__/` so it can never be imported by shipping code.
 */
export type FakeTransport = Transport & {
  /** Every frame the code under test sent, in order. */
  sent: unknown[]
  /** Deliver a frame as if the relay had sent it. */
  push(frame: unknown): void
  /** Report a connection status change. */
  setStatus(status: TransportStatus): void
  closed: boolean
}

export function fakeTransport(): FakeTransport {
  const frameListeners = new Set<(frame: unknown) => void>()
  const statusListeners = new Set<(status: TransportStatus) => void>()

  const fake: FakeTransport = {
    sent: [],
    closed: false,
    send(frame) {
      // Round-trip through JSON so a test can never assert on a live object
      // reference that the real socket would have flattened.
      fake.sent.push(JSON.parse(JSON.stringify(frame)))
    },
    close() {
      fake.closed = true
      frameListeners.clear()
      statusListeners.clear()
    },
    onFrame(listener) {
      frameListeners.add(listener)
      return () => frameListeners.delete(listener)
    },
    onStatus(listener) {
      statusListeners.add(listener)
      return () => statusListeners.delete(listener)
    },
    push(frame) {
      for (const listener of [...frameListeners]) listener(frame)
    },
    setStatus(status) {
      for (const listener of [...statusListeners]) listener(status)
    },
  }

  return fake
}
