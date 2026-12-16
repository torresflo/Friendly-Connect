import { useEffect, useRef, useState } from 'react'
import type { GameFile } from '@/engine/schema'
import type { MatchState } from '@/engine/machine/types'
import {
  ANY_SESSION,
  broadcastChannel,
  isRealSession,
  parseHostFrame,
  sessionFromHash,
  type JoinInfo,
  type ScreenChannel,
  type StateSnapshot,
} from './channel'

/**
 * The player window's end of the link.
 *
 * It holds a `MatchState` it was handed and nothing else: no reducer, no clock,
 * no game file of its own. Everything it knows arrived on the channel, which is
 * why this window can be closed and reopened mid-match without the match
 * noticing - a fresh `hello` fetches the lot.
 */

export type LinkStatus =
  /** Nothing has arrived yet, or the host went away. */
  | 'waiting'
  /** A state is on hand and the board can be drawn. */
  | 'live'
  /** The host said goodbye. The match is over or the host quit. */
  | 'ended'

export type PlayerLink = {
  status: LinkStatus
  state: MatchState | null
  muted: boolean
  /** Where teams point their phones, once the host has asked for devices. */
  join: JoinInfo | null
  /** The hieroglyph the host is pointing at on a picker. */
  hover: string | null
  /** The host is checking the speakers from the setup screen. */
  soundTest: boolean
}

/** The session named in the URL, when the host opened this window itself. */
function sessionFromLocation(): string | null {
  return typeof window === 'undefined' ? null : sessionFromHash(window.location.hash)
}

export function usePlayerLink(
  /**
   * Which host to follow. Null - a window opened by hand, with no hash - means
   * "whichever one is out there": it asks with `ANY_SESSION` and latches onto
   * whoever answers first, which is also what keeps two host tabs apart.
   */
  session: string | null = sessionFromLocation(),
  makeChannel: () => ScreenChannel = broadcastChannel,
): PlayerLink {
  const [status, setStatus] = useState<LinkStatus>('waiting')
  const [state, setState] = useState<MatchState | null>(null)
  const [muted, setMuted] = useState(false)
  const [join, setJoin] = useState<JoinInfo | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [soundTest, setSoundTest] = useState(false)

  /* The game file arrives once and is then re-attached to every snapshot. A
     snapshot that lands before it is kept here until it can be assembled. */
  const gameRef = useRef<GameFile | null>(null)
  const pendingRef = useRef<StateSnapshot | null>(null)
  /* Whose match this is. Fixed from the start when the hash named one, and
     otherwise settled by the first host that answers. */
  const boundRef = useRef<string | null>(session)

  const makeChannelRef = useRef(makeChannel)
  makeChannelRef.current = makeChannel

  useEffect(() => {
    const channel = makeChannelRef.current()
    boundRef.current = session

    /** Who to name in a frame: the host we follow, or "anyone" until we know. */
    const address = () => boundRef.current ?? ANY_SESSION

    const off = channel.onFrame((raw) => {
      const frame = parseHostFrame(raw)
      if (!frame) return

      const bound = boundRef.current
      if (bound === null) {
        // First host to speak wins, and every later frame is matched against it.
        if (!isRealSession(frame.session)) return
        boundRef.current = frame.session
      } else if (frame.session !== bound) {
        return
      }

      if (frame.t === 'game') {
        gameRef.current = frame.game
        // Assemble anything that got here first, so a snapshot is never lost
        // to arriving a beat early.
        const pending = pendingRef.current
        if (pending) {
          pendingRef.current = null
          setState({ ...pending, game: frame.game })
          setStatus('live')
        }
        return
      }

      if (frame.t === 'state') {
        setMuted(frame.muted)
        setJoin(frame.join)
        setHover(frame.hover)
        setSoundTest(frame.soundTest)
        const game = gameRef.current
        if (!game) {
          pendingRef.current = frame.state
          // Ask again. The host answers a hello with the game and then the
          // state, so this is how the window recovers from any lost frame.
          channel.post({ t: 'hello', session: address() })
          return
        }
        setState({ ...frame.state, game })
        setStatus('live')
        return
      }

      if (frame.t === 'bye') {
        gameRef.current = null
        pendingRef.current = null
        setJoin(null)
        setStatus('ended')
      }
    })

    channel.post({ t: 'hello', session: address() })

    /* Tell the host on the way out, so its warning comes back up the moment
       this window is closed rather than at the next thing that happens. */
    const leave = () => channel.post({ t: 'gone', session: address() })
    window.addEventListener('pagehide', leave)

    return () => {
      window.removeEventListener('pagehide', leave)
      off()
      leave()
      channel.close()
    }
  }, [session])

  return { status, state, muted, join, hover, soundTest }
}
