import type { Transport, TransportStatus } from '../transport'

/**
 * An in-memory stand-in for `server/relay.mjs`, so a test can wire a real host
 * to a real device with no socket and no server.
 *
 * It does exactly what the relay does and nothing more: route a `msg` frame by
 * its `to` field, and answer the two handshakes. It never looks inside `body`,
 * for the same reason the real relay does not - if this needed to understand
 * the game, the real one would too.
 *
 * The real relay's own behaviour is covered separately: `protocol.test.ts`
 * pins the field names it hard-codes against this module's types.
 */

type Listener<T> = (value: T) => void

function makeSide() {
  const frames = new Set<Listener<unknown>>()
  const statuses = new Set<Listener<TransportStatus>>()
  return { frames, statuses }
}

export type Link = {
  host: Transport
  device(slot: 0 | 1): Transport
  /** Brings up whichever transports have been created, in relay order. */
  connect(): void
  room: string
}

export function linkedRelay(room = 'K7QX'): Link {
  const hostSide = makeSide()
  const deviceSides = new Map<0 | 1, ReturnType<typeof makeSide>>()
  let hostReady = false

  const deliver = (side: ReturnType<typeof makeSide>, frame: unknown) => {
    for (const listener of [...side.frames]) listener(frame)
  }

  const transportFor = (
    side: ReturnType<typeof makeSide>,
    onSend: (frame: unknown) => void,
  ): Transport => ({
    send: onSend,
    close() {
      side.frames.clear()
      side.statuses.clear()
    },
    onFrame(listener) {
      side.frames.add(listener)
      return () => side.frames.delete(listener)
    },
    onStatus(listener) {
      side.statuses.add(listener)
      return () => side.statuses.delete(listener)
    },
  })

  const host = transportFor(hostSide, (raw) => {
    const frame = raw as { kind?: string; to?: 'host' | 0 | 1; body?: unknown }
    if (frame.kind === 'host-hello') {
      hostReady = true
      // A real relay always reports its interfaces; without one there is
      // genuinely nowhere to point a phone and the panel says so.
      deliver(hostSide, {
        v: 1,
        kind: 'welcome',
        role: 'host',
        room,
        nics: [{ name: 'Wi-Fi', address: '192.168.1.14' }],
      })
      return
    }
    if (frame.kind === 'msg' && frame.to !== 'host' && frame.to !== undefined) {
      const target = deviceSides.get(frame.to)
      if (target) deliver(target, { v: 1, kind: 'msg', from: 'host', body: frame.body })
    }
  })

  const device = (slot: 0 | 1): Transport => {
    const side = deviceSides.get(slot) ?? makeSide()
    deviceSides.set(slot, side)
    return transportFor(side, (raw) => {
      const frame = raw as { kind?: string; to?: 'host' | 0 | 1; body?: unknown }
      if (frame.kind === 'device-hello') {
        if (!hostReady) {
          deliver(side, { v: 1, kind: 'error', reason: 'no-room' })
          return
        }
        deliver(side, { v: 1, kind: 'welcome', role: 'device', room, slot })
        deliver(hostSide, { v: 1, kind: 'joined', slot, deviceId: `device-${slot}` })
        return
      }
      if (frame.kind === 'msg' && frame.to === 'host') {
        deliver(hostSide, { v: 1, kind: 'msg', from: slot, body: frame.body })
      }
    })
  }

  return {
    host,
    device,
    room,
    connect() {
      for (const listener of [...hostSide.statuses]) listener('open')
      for (const side of deviceSides.values()) {
        for (const listener of [...side.statuses]) listener('open')
      }
    },
  }
}
