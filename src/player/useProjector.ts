import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MatchState } from '@/engine/machine/types'
import {
  addressesHost,
  broadcastChannel,
  newSession,
  parsePlayerFrame,
  type Envelope,
  type ScreenChannel,
} from './channel'

/**
 * The host's end of the link.
 *
 * The host window is the only reducer and the only clock in the match; this
 * hook is how what it decides reaches the room. It opens the second window,
 * posts a snapshot whenever the state changes, and reports whether anyone is
 * on the other end.
 *
 * Presence lives here rather than on `MatchState` for the same reason companion
 * presence does: nothing in the rulebook reads it. A match scores identically
 * whether the room is watching or not.
 */

export type ProjectorStatus =
  /** No window has been opened, or the one that was is gone. */
  | 'closed'
  /** A window was opened; it has not said hello yet. */
  | 'waiting'
  /** The player window is up and receiving. */
  | 'live'

export type Projector = {
  status: ProjectorStatus
  session: string
  open: () => void
  close: () => void
}

/** Where the player document lives, relative to the host document. */
export const PLAYER_URL = '/player.html'

/**
 * The fixed window name is what makes "open" idempotent: pressing it twice
 * focuses the window that is already there rather than spawning a second one.
 */
const WINDOW_NAME = 'oc-player'

export function useProjector(
  state: MatchState,
  envelope: Envelope,
  makeChannel: () => ScreenChannel = broadcastChannel,
): Projector {
  /*
   * Broken down to primitives and put back together, so a caller building the
   * envelope inline in its render cannot make this post a snapshot on every
   * render just by handing over a new object each time.
   */
  const { muted, hover, soundTest } = envelope
  const room = envelope.join?.room ?? null
  const origin = envelope.join?.origin ?? null
  const join = useMemo(() => (room && origin ? { room, origin } : null), [room, origin])

  const session = useMemo(() => newSession(), [])
  const [status, setStatus] = useState<ProjectorStatus>('closed')
  /*
   * Bumped by every hello. It is what re-runs the effect below for a player
   * window that reloads while the status is already 'live' - without it, a
   * reconnecting window would sit there waiting for the match to move.
   */
  const [handshake, setHandshake] = useState(0)

  const channelRef = useRef<ScreenChannel | null>(null)
  const windowRef = useRef<Window | null>(null)
  const revRef = useRef(0)
  /* Which session the game file has been handed to. Reset when a player
     window reconnects, so a reloaded player is sent the game again. */
  const gameSentRef = useRef(false)

  /* Held in a ref so the channel is not torn down and rebuilt on every tick of
     the clock - only the effect below reads it, and only to open a channel. */
  const makeChannelRef = useRef(makeChannel)
  makeChannelRef.current = makeChannel

  /* One channel for the life of the host screen. It is opened whether or not a
     player window exists - it costs nothing, and it is what lets a player
     window opened by hand, or reloaded, find its way back in. */
  useEffect(() => {
    const channel = makeChannelRef.current()
    channelRef.current = channel

    const off = channel.onFrame((raw) => {
      const frame = parsePlayerFrame(raw)
      if (!frame || !addressesHost(frame, session)) return

      if (frame.t === 'hello') {
        // A fresh hello means a fresh player, which needs the game again. The
        // effect below does the sending - all of it, so a snapshot is never
        // posted twice for one moment of the match.
        gameSentRef.current = false
        setStatus('live')
        setHandshake((n) => n + 1)
      }

      if (frame.t === 'gone') {
        gameSentRef.current = false
        setStatus('closed')
      }
    })

    return () => {
      off()
      channel.post({ t: 'bye', session })
      channel.close()
      channelRef.current = null
      // The window was opened for this match, so it goes with it. A window the
      // host opened by hand in another tab is not ours and is left alone.
      windowRef.current?.close()
      windowRef.current = null
    }
  }, [session])

  /*
   * The only thing that ever posts to the room, so what it sees is always a
   * whole state rather than a diff - which is what makes a window that closed
   * and came back self-healing. Nothing is sent while nobody is listening: a
   * projector-less rehearsal is silent on the wire.
   */
  useEffect(() => {
    const channel = channelRef.current
    if (!channel || status !== 'live') return
    if (!gameSentRef.current) {
      sendGame(channel, session, state)
      gameSentRef.current = true
    }
    sendState(channel, session, ++revRef.current, { muted, join, hover, soundTest }, state)
  }, [state, muted, join, hover, soundTest, status, handshake, session])

  const open = useCallback(() => {
    const opened = window.open(`${PLAYER_URL}#${session}`, WINDOW_NAME)
    windowRef.current = opened
    // A blocked popup returns null. Say nothing changed rather than claiming a
    // window that is not there; the host screen keeps showing its warning.
    if (opened) {
      opened.focus()
      setStatus((current) => (current === 'live' ? current : 'waiting'))
    }
  }, [session])

  const close = useCallback(() => {
    channelRef.current?.post({ t: 'bye', session })
    windowRef.current?.close()
    windowRef.current = null
    gameSentRef.current = false
    setStatus('closed')
  }, [session])

  return { status, session, open, close }
}

function sendGame(channel: ScreenChannel, session: string, state: MatchState): void {
  channel.post({ t: 'game', session, game: state.game })
}

function sendState(
  channel: ScreenChannel,
  session: string,
  rev: number,
  envelope: Envelope,
  state: MatchState,
): void {
  const { game: _game, ...snapshot } = state
  channel.post({ t: 'state', session, rev, ...envelope, state: snapshot })
}
