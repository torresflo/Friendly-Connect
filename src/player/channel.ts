import type { GameFile } from '@/engine/schema'
import type { MatchState } from '@/engine/machine/types'

/**
 * The wire between the host window and the player window.
 *
 * Both are documents of the same origin on the same machine, so a
 * `BroadcastChannel` carries them - no relay, no socket, no certificate, and
 * `npm run dev` is untouched. This file is the seam: everything above it takes
 * a `ScreenChannel` and never mentions `BroadcastChannel`, which is what lets
 * the whole split be tested with two React trees in one jsdom. The companion
 * layer earns its testability the same way, in `companion/transport.ts`.
 */

export const CHANNEL_NAME = 'oc-player'

export type ScreenChannel = {
  post(frame: unknown): void
  /** Returns an unsubscribe function. */
  onFrame(listener: (frame: unknown) => void): () => void
  close(): void
}

/* --------------------------------------------------------------- frames */

/**
 * `MatchState` minus the game file.
 *
 * The game travels once, on the handshake, and every snapshot after it leaves
 * `game` out. It is by far the biggest thing in the state - images and audio
 * are embedded data URLs - and it never changes during a match, so posting it
 * with every tick of the clock would push megabytes a second down a channel
 * that only needs to say which clue is up. The player re-attaches it.
 */
export type StateSnapshot = Omit<MatchState, 'game'>

/**
 * Where teams point their phones, when the host has asked for devices.
 *
 * It rides the envelope rather than `MatchState` for the same reason `muted`
 * does: nothing in the rulebook reads it. The player screen turns it into two
 * QR codes so a team can join from across the room instead of crowding the
 * host's laptop.
 */
export type JoinInfo = { room: string; origin: string }

/**
 * What the room is told besides the match itself. None of these is a rule, so
 * none belongs on `MatchState`.
 */
export type Envelope = {
  /** The room's speakers - the host window plays nothing. */
  muted: boolean
  /** Non-null only once team devices are up. */
  join: JoinInfo | null
  /** The hieroglyph the host's pointer is over on a picker, so the room sees it lit too. */
  hover: string | null
  /** The host is checking the room's speakers from the setup screen. */
  soundTest: boolean
}

export type HostFrame =
  | { t: 'game'; session: string; game: GameFile }
  | ({ t: 'state'; session: string; rev: number; state: StateSnapshot } & Envelope)
  | { t: 'bye'; session: string }

/**
 * `session` on a player frame may be `ANY_SESSION`, meaning "whichever host is
 * out there". A player window opened from the host has the session in its URL
 * hash and names it; one opened by hand has no hash and has to ask. The host
 * answers either, and its reply is what the player then latches onto.
 */
export const ANY_SESSION = '*'

export type PlayerFrame =
  | { t: 'hello'; session: string }
  | { t: 'gone'; session: string }

/** Whether a player frame is addressed to this host. */
export function addressesHost(frame: PlayerFrame, session: string): boolean {
  return frame.session === session || frame.session === ANY_SESSION
}

/* --------------------------------------------------------------- parsing */

/*
 * Hand-written, the way `companion/protocol.ts` is: the player document has no
 * reason to pull the Zod schema layer in, and the only thing that ever writes
 * these frames is the host window two files away. What matters is the shape,
 * not deep validation - a malformed frame is dropped rather than thrown on.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function parseHostFrame(frame: unknown): HostFrame | null {
  if (!isRecord(frame)) return null
  if (typeof frame.session !== 'string' || frame.session === '') return null
  const session = frame.session

  if (frame.t === 'game') {
    return isRecord(frame.game) ? { t: 'game', session, game: frame.game as GameFile } : null
  }
  if (frame.t === 'state') {
    if (typeof frame.rev !== 'number' || !isRecord(frame.state)) return null
    return {
      t: 'state',
      session,
      rev: frame.rev,
      muted: frame.muted === true,
      join: parseJoin(frame.join),
      hover: typeof frame.hover === 'string' ? frame.hover : null,
      soundTest: frame.soundTest === true,
      state: frame.state as StateSnapshot,
    }
  }
  if (frame.t === 'bye') return { t: 'bye', session }
  return null
}

/** Absent, half-written or the wrong shape all mean the same: no codes to show. */
function parseJoin(value: unknown): JoinInfo | null {
  if (!isRecord(value)) return null
  const { room, origin } = value
  if (typeof room !== 'string' || room === '') return null
  if (typeof origin !== 'string' || origin === '') return null
  return { room, origin }
}

export function parsePlayerFrame(frame: unknown): PlayerFrame | null {
  if (!isRecord(frame)) return null
  if (typeof frame.session !== 'string' || frame.session === '') return null
  if (frame.t === 'hello' || frame.t === 'gone') {
    return { t: frame.t, session: frame.session }
  }
  return null
}

/* --------------------------------------------------------------- session */

/**
 * A `BroadcastChannel` is origin-wide, so two host tabs would otherwise shout
 * over each other. The host mints one of these, opens the player window at
 * `player.html#<session>`, and both ends drop anything that names a different
 * one. Same trick as the `#K7QX-0` join hash in `companion/protocol.ts`.
 */
export function newSession(): string {
  return Math.random().toString(36).slice(2, 10)
}

export function sessionFromHash(hash: string): string | null {
  const value = hash.replace(/^#/, '')
  return /^[a-z0-9]{4,32}$/i.test(value) ? value : null
}

/** `newSession` never produces this, so a host can never be addressed by accident. */
export function isRealSession(session: string): boolean {
  return session !== ANY_SESSION && session !== ''
}

/* --------------------------------------------------------------- the real one */

export function broadcastChannel(name: string = CHANNEL_NAME): ScreenChannel {
  const listeners = new Set<(frame: unknown) => void>()

  let channel: BroadcastChannel | null = null
  try {
    channel = new BroadcastChannel(name)
  } catch {
    // No BroadcastChannel here. Stay inert rather than throwing into a render;
    // the host will simply never see a player and will say so.
  }

  channel?.addEventListener('message', (event: MessageEvent) => {
    for (const listener of [...listeners]) {
      try {
        listener(event.data)
      } catch {
        // A broken listener must not take the channel down with it.
      }
    }
  })

  return {
    post(frame) {
      try {
        channel?.postMessage(frame)
      } catch {
        // Something in the frame was not structured-cloneable. Dropping it is
        // safe: the next snapshot is a full one, so the board self-heals.
      }
    },
    onFrame(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    close() {
      listeners.clear()
      channel?.close()
      channel = null
    },
  }
}
