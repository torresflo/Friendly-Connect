import type { DeviceView } from './view'

/**
 * The wire format, in two layers.
 *
 * The *envelope* (`ClientFrame` / `ServerFrame`) is what `server/relay.mjs`
 * reads: `v`, `kind`, `to`, `addr`, `room`, `slot`, `deviceId`. The *body*
 * (`HostMessage` / `DeviceMessage`) is opaque to the relay, which passes it
 * through by reference and never looks inside.
 *
 * The relay is untyped `.mjs` and cannot import any of this, so
 * `__tests__/protocol.test.ts` asserts the field names and version below
 * against the literals the relay hard-codes. Renaming something here fails
 * `npm test` rather than failing on a phone at quiz night.
 *
 * Parsers are hand-written rather than Zod on purpose: this module is imported
 * by the device bundle, which must not drag in the schema layer to show a
 * buzzer.
 */

export const PROTOCOL_VERSION = 1
/** The relay's path. Distinct from Vite's HMR socket, which shares the port. */
export const RELAY_PATH = '/__companion'

/**
 * A team's seat. There are exactly two, and the QR code carries which.
 *
 * It addresses the *team*, not a phone: several devices may sit on one slot and
 * a frame sent to it reaches all of them. `Addr` is how a single one is named.
 */
export type Slot = 0 | 1

/**
 * One device's address within a room, assigned by the relay (`d1`, `d2`, ...)
 * and never reused. Assigned rather than claimed: a phone's own `deviceId`
 * would let it name - and so answer for - a teammate.
 */
export type Addr = string

export type Nic = { name: string; address: string }

export type ErrorReason = 'no-room' | 'replaced' | 'bad-frame' | 'version' | 'full'

export type RejectReason =
  /** Rounds 1&2: not the active team. Wall: not your wall. */
  | 'not-your-turn'
  /** Rounds 1&2: no clue is on the board yet. */
  | 'too-early'
  /** Rounds 1&2: the question's clock has run out. */
  | 'out-of-time'
  /** Round 4: this team already answered this clue wrongly. */
  | 'locked-out'
  /** A buzz already landed - possibly the other team's, by milliseconds. */
  | 'someone-buzzed'
  /** The host has paused the match. */
  | 'paused'
  /** Wrong phase, frozen wall, setup, final. */
  | 'not-now'

/* ------------------------------------------------------------- the body */

export type HostMessage =
  /**
   * A full snapshot. `rev` is monotonic per *team* - a team's phones all show
   * the same screen, so one frame is sent to the slot and the relay duplicates
   * it. Every socket still sees the revisions in order; drop anything older.
   */
  | { t: 'state'; rev: number; view: DeviceView }
  /**
   * Answers exactly one intent, by nonce, and is the one thing sent to a single
   * device rather than to a team: a mistap should not flash red on a
   * teammate's phone. There is no ack for success - a successful intent is
   * visible in the next snapshot.
   */
  | { t: 'reject'; nonce: number; reason: RejectReason }
  /** The host left play mode. */
  | { t: 'bye' }

export type DeviceMessage =
  /** Just connected or reconnected - please send a snapshot. */
  | { t: 'hello' }
  | { t: 'buzz'; nonce: number }
  | { t: 'tile'; tileId: string; nonce: number }
  | { t: 'clear'; nonce: number }

/* --------------------------------------------------------- the envelope */

export type ClientFrame =
  /** `room` re-requests a code after a host reload, so the QR stays valid. */
  | { v: 1; kind: 'host-hello'; room?: string }
  | { v: 1; kind: 'device-hello'; room: string; slot: Slot; deviceId: string }
  /**
   * `room` is deliberately absent: it comes from the socket's registration, so
   * a frame cannot address a room the sender never joined. `addr` narrows a
   * team broadcast to one of its devices, and is ignored on `to: 'host'`.
   */
  | { v: 1; kind: 'msg'; to: 'host' | Slot; addr?: Addr; body: HostMessage | DeviceMessage }

export type ServerFrame =
  | { v: 1; kind: 'welcome'; role: 'host'; room: string; nics: Nic[] }
  | { v: 1; kind: 'welcome'; role: 'device'; room: string; slot: Slot }
  | { v: 1; kind: 'joined'; slot: Slot; addr: Addr; deviceId: string }
  | { v: 1; kind: 'left'; slot: Slot; addr: Addr }
  | { v: 1; kind: 'host-gone' }
  /** `addr` is the device that sent it, and is absent from the host. */
  | { v: 1; kind: 'msg'; from: 'host' | Slot; addr?: Addr; body: unknown }
  | { v: 1; kind: 'error'; reason: ErrorReason }

/* ----------------------------------------------------------- the parsers */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function isSlot(value: unknown): value is Slot {
  return value === 0 || value === 1
}

/** Narrows a frame arriving from the relay. Returns null for anything unknown. */
export function parseServerFrame(raw: unknown): ServerFrame | null {
  if (!isRecord(raw) || raw.v !== PROTOCOL_VERSION) return null

  switch (raw.kind) {
    case 'welcome': {
      if (typeof raw.room !== 'string') return null
      if (raw.role === 'host') {
        const nics = Array.isArray(raw.nics)
          ? raw.nics.filter(
              (n): n is Nic =>
                isRecord(n) && typeof n.name === 'string' && typeof n.address === 'string',
            )
          : []
        return { v: 1, kind: 'welcome', role: 'host', room: raw.room, nics }
      }
      if (raw.role === 'device' && isSlot(raw.slot)) {
        return { v: 1, kind: 'welcome', role: 'device', room: raw.room, slot: raw.slot }
      }
      return null
    }
    case 'joined':
      // Presence is keyed by `addr`, so one without it could never be removed.
      if (!isSlot(raw.slot) || typeof raw.addr !== 'string') return null
      return {
        v: 1,
        kind: 'joined',
        slot: raw.slot,
        addr: raw.addr,
        deviceId: typeof raw.deviceId === 'string' ? raw.deviceId : '',
      }
    case 'left':
      if (!isSlot(raw.slot) || typeof raw.addr !== 'string') return null
      return { v: 1, kind: 'left', slot: raw.slot, addr: raw.addr }
    case 'host-gone':
      return { v: 1, kind: 'host-gone' }
    case 'msg': {
      const from = raw.from === 'host' ? 'host' : isSlot(raw.from) ? raw.from : null
      if (from === null) return null
      return {
        v: 1,
        kind: 'msg',
        from,
        ...(typeof raw.addr === 'string' ? { addr: raw.addr } : {}),
        body: raw.body,
      }
    }
    case 'error': {
      const reasons: ErrorReason[] = ['no-room', 'replaced', 'bad-frame', 'version', 'full']
      if (!reasons.includes(raw.reason as ErrorReason)) return null
      return { v: 1, kind: 'error', reason: raw.reason as ErrorReason }
    }
    default:
      return null
  }
}

/** Narrows a body sent by a device. The host trusts nothing a phone says. */
export function parseDeviceMessage(raw: unknown): DeviceMessage | null {
  if (!isRecord(raw)) return null
  const nonce = typeof raw.nonce === 'number' && Number.isFinite(raw.nonce) ? raw.nonce : null

  switch (raw.t) {
    case 'hello':
      return { t: 'hello' }
    case 'buzz':
      return nonce === null ? null : { t: 'buzz', nonce }
    case 'clear':
      return nonce === null ? null : { t: 'clear', nonce }
    case 'tile':
      if (nonce === null || typeof raw.tileId !== 'string') return null
      return { t: 'tile', tileId: raw.tileId, nonce }
    default:
      return null
  }
}

/** Narrows a body sent by the host. */
export function parseHostMessage(raw: unknown): HostMessage | null {
  if (!isRecord(raw)) return null

  switch (raw.t) {
    case 'bye':
      return { t: 'bye' }
    case 'state':
      if (typeof raw.rev !== 'number' || !isRecord(raw.view)) return null
      // The view is built by our own projection on the other end of the wire;
      // re-validating every field would be ceremony without a threat model.
      return { t: 'state', rev: raw.rev, view: raw.view as unknown as DeviceView }
    case 'reject': {
      const reasons: RejectReason[] = [
        'not-your-turn',
        'too-early',
        'out-of-time',
        'locked-out',
        'someone-buzzed',
        'paused',
        'not-now',
      ]
      if (typeof raw.nonce !== 'number') return null
      if (!reasons.includes(raw.reason as RejectReason)) return null
      return { t: 'reject', nonce: raw.nonce, reason: raw.reason as RejectReason }
    }
    default:
      return null
  }
}

/* -------------------------------------------------------------- the URL */

/** The QR carries the room and the seat: `#K7QX-0`. Scanning it *is* the claim. */
const HASH_PATTERN = /^#?([0-9A-Z]{4})-([01])$/

export function formatJoinHash(room: string, slot: Slot): string {
  return `${room}-${slot}`
}

export function parseJoinHash(hash: string): { room: string; slot: Slot } | null {
  const match = HASH_PATTERN.exec(hash.trim().toUpperCase())
  if (!match) return null
  const [, room, slot] = match
  if (room === undefined || slot === undefined) return null
  return { room, slot: slot === '0' ? 0 : 1 }
}
