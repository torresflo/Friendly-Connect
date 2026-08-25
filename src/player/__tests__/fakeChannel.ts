import type { ScreenChannel } from '../channel'

/**
 * A `BroadcastChannel` without a browser.
 *
 * `channelBus()` hands back a factory; every channel it makes shares one bus
 * and, like the real thing, never receives its own posts. That is what lets a
 * test render the host screen and the player screen into the same jsdom and
 * have them talk exactly as two windows would.
 *
 * The same seam `companion/__tests__/fakeTransport.ts` provides for the relay.
 */
export function channelBus(): {
  make: () => ScreenChannel
  /** Every frame posted on the bus, in order. Handy for "sent once" assertions. */
  frames: unknown[]
} {
  type Member = { listeners: Set<(frame: unknown) => void>; open: boolean }
  const members: Member[] = []
  const frames: unknown[] = []

  function make(): ScreenChannel {
    const self: Member = { listeners: new Set(), open: true }
    members.push(self)

    return {
      post(frame) {
        if (!self.open) return
        frames.push(frame)
        for (const member of [...members]) {
          if (member === self || !member.open) continue
          for (const listener of [...member.listeners]) listener(frame)
        }
      },
      onFrame(listener) {
        self.listeners.add(listener)
        return () => self.listeners.delete(listener)
      },
      close() {
        self.listeners.clear()
        self.open = false
      },
    }
  }

  return { make, frames }
}
