import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useWakeLock } from '@/ui/hooks/useWakeLock'
import { relayUrl, type BrowserLocation } from '../lan'
import {
  parseHostMessage,
  parseJoinHash,
  parseServerFrame,
  PROTOCOL_VERSION,
  RELAY_PATH,
  type ClientFrame,
  type DeviceMessage,
  type RejectReason,
} from '../protocol'
import { backoffDelay, webSocketTransport, type Transport } from '../transport'
import type { DeviceView } from '../view'
import { Buzzer } from './Buzzer'
import { DeviceWall } from './DeviceWall'
import { Waiting } from './Waiting'
import styles from './DeviceApp.module.css'

/**
 * The whole team device.
 *
 * It holds no derived game state: every screen comes from the last snapshot
 * the host sent. That is what keeps the two ends honest - there is no second
 * copy of the rulebook here to disagree with the first.
 */

export type Connection =
  | { kind: 'connecting' }
  | { kind: 'open' }
  /** This browser scanned again elsewhere and took its own seat back. */
  | { kind: 'replaced' }
  /** The team is at its limit of phones. Stop retrying; nothing will change. */
  | { kind: 'full' }
  | { kind: 'no-room' }
  | { kind: 'host-gone' }
  | { kind: 'bad-link' }

export type Rejection = { nonce: number; reason: RejectReason }

function readLocation(): BrowserLocation {
  const { protocol, hostname, port } = window.location
  return { protocol, hostname, port }
}

/** Stable per browser, so the host can tell a reconnect from a new phone. */
function deviceId(): string {
  const key = 'companion.deviceId'
  try {
    const existing = window.localStorage.getItem(key)
    if (existing) return existing
    const made = Math.random().toString(36).slice(2, 10)
    window.localStorage.setItem(key, made)
    return made
  } catch {
    return Math.random().toString(36).slice(2, 10)
  }
}

export function DeviceApp({
  makeTransport,
  hash,
}: {
  /** Injected by tests so the whole app can be driven without a socket. */
  makeTransport?: (url: string) => Transport
  hash?: string
}) {
  const claim = useMemo(() => parseJoinHash(hash ?? window.location.hash), [hash])

  const [connection, setConnection] = useState<Connection>(
    claim ? { kind: 'connecting' } : { kind: 'bad-link' },
  )
  const [view, setView] = useState<DeviceView | null>(null)
  const [rejection, setRejection] = useState<Rejection | null>(null)

  const transportRef = useRef<Transport | null>(null)
  const revRef = useRef(-1)
  const nonceRef = useRef(0)
  /*
   * Kept out of the socket effect's dependencies: an inline arrow from a
   * caller would otherwise reconnect the phone on every render.
   */
  const makeTransportRef = useRef(makeTransport)
  makeTransportRef.current = makeTransport

  const send = useCallback((body: DeviceMessage) => {
    const frame: ClientFrame = { v: PROTOCOL_VERSION, kind: 'msg', to: 'host', body }
    transportRef.current?.send(frame)
  }, [])

  /** Returns the nonce so a caller can tie a rejection back to its own tap. */
  const sendIntent = useCallback(
    (make: (nonce: number) => DeviceMessage) => {
      const nonce = ++nonceRef.current
      send(make(nonce))
      return nonce
    },
    [send],
  )

  useEffect(() => {
    if (!claim) return

    let cancelled = false
    let attempt = 0
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    /** Set once this device has been told to stop trying. */
    let done = false

    const open = () => {
      if (cancelled || done) return
      setConnection((current) => (current.kind === 'open' ? current : { kind: 'connecting' }))

      const transport = (makeTransportRef.current ?? webSocketTransport)(
        relayUrl(readLocation(), RELAY_PATH),
      )
      transportRef.current = transport

      transport.onStatus((status) => {
        if (cancelled) return
        if (status === 'open') {
          transport.send({
            v: PROTOCOL_VERSION,
            kind: 'device-hello',
            room: claim.room,
            slot: claim.slot,
            deviceId: deviceId(),
          } satisfies ClientFrame)
          return
        }
        transportRef.current = null
        if (done) return
        // A phone that locked, or a host that restarted. Keep trying: the
        // room may well come back, and the player should not have to rescan.
        retryTimer = setTimeout(open, backoffDelay(attempt++))
      })

      transport.onFrame((raw) => {
        if (cancelled) return
        const frame = parseServerFrame(raw)
        if (!frame) return

        switch (frame.kind) {
          case 'welcome':
            if (frame.role !== 'device') return
            attempt = 0
            revRef.current = -1
            setConnection({ kind: 'open' })
            // The host does not know we are back until we say so.
            send({ t: 'hello' })
            return
          case 'host-gone':
            setView(null)
            setConnection({ kind: 'host-gone' })
            return
          case 'error':
            // Both of these are settled: retrying would only ask the same
            // question again and get the same answer.
            if (frame.reason === 'replaced') {
              done = true
              setView(null)
              setConnection({ kind: 'replaced' })
            } else if (frame.reason === 'full') {
              done = true
              setView(null)
              setConnection({ kind: 'full' })
            } else if (frame.reason === 'no-room') {
              setView(null)
              setConnection({ kind: 'no-room' })
            }
            return
          case 'msg': {
            if (frame.from !== 'host') return
            const message = parseHostMessage(frame.body)
            if (!message) return
            if (message.t === 'state') {
              // Out-of-order snapshots cannot happen on one TCP socket, but a
              // reconnect makes it cheap insurance.
              if (message.rev <= revRef.current) return
              revRef.current = message.rev
              setView(message.view)
            } else if (message.t === 'reject') {
              setRejection({ nonce: message.nonce, reason: message.reason })
            } else if (message.t === 'bye') {
              setView(null)
              setConnection({ kind: 'host-gone' })
            }
            return
          }
          default:
            return
        }
      })
    }

    // Deferred so StrictMode's throwaway first mount opens no socket at all.
    const boot = setTimeout(open, 0)

    return () => {
      cancelled = true
      clearTimeout(boot)
      clearTimeout(retryTimer)
      transportRef.current?.close()
      transportRef.current = null
    }
  }, [claim, send])

  /* A rejection is a flash, not a state - it clears itself. */
  useEffect(() => {
    if (!rejection) return
    const timer = setTimeout(() => setRejection(null), 1200)
    return () => clearTimeout(timer)
  }, [rejection])

  // Requirement 3: the screen stays awake while it is this team's turn, and
  // is released the moment it is not, so a pocketed phone is not held on.
  useWakeLock(view?.yourTurn === true)

  const side = claim?.slot === 1 ? 'b' : 'a'

  return (
    <div className={styles.device} data-side={side}>
      <Body
        connection={connection}
        view={view}
        rejection={rejection}
        onBuzz={() => sendIntent((nonce) => ({ t: 'buzz', nonce }))}
        onTile={(tileId) => sendIntent((nonce) => ({ t: 'tile', tileId, nonce }))}
        onClear={() => sendIntent((nonce) => ({ t: 'clear', nonce }))}
      />
    </div>
  )
}

function Body({
  connection,
  view,
  rejection,
  onBuzz,
  onTile,
  onClear,
}: {
  connection: Connection
  view: DeviceView | null
  rejection: Rejection | null
  onBuzz: () => number
  onTile: (tileId: string) => number
  onClear: () => number
}) {
  if (connection.kind === 'bad-link') {
    return (
      <Waiting
        title="That link is not a team link"
        detail="Scan the QR code on the host's screen again."
      />
    )
  }
  if (connection.kind === 'replaced') {
    return (
      <Waiting
        title="This phone reconnected elsewhere"
        detail="Another tab on this phone took its place. Scan again to come back."
      />
    )
  }
  if (connection.kind === 'full') {
    return (
      <Waiting
        title="This team already has three phones"
        detail="Ask a teammate to close theirs, then scan again."
      />
    )
  }
  if (connection.kind === 'no-room') {
    return (
      <Waiting
        title="Waiting for the host"
        detail="That room is not open yet. This will connect on its own."
        retrying
      />
    )
  }
  if (connection.kind === 'host-gone') {
    return (
      <Waiting
        title="The host closed the match"
        detail="Still listening, in case it comes back."
        retrying
      />
    )
  }
  if (connection.kind === 'connecting' || !view) {
    return <Waiting title="Connecting" detail="Finding the host on this network." retrying />
  }

  if (view.screen === 'buzzer' && view.buzzer) {
    return <Buzzer view={view} buzzer={view.buzzer} rejection={rejection} onBuzz={onBuzz} />
  }
  if (view.screen === 'wall' && view.wall) {
    return <DeviceWall view={view} wall={view.wall} onTile={onTile} onClear={onClear} />
  }
  return <Waiting title={view.teamName} detail={idleDetail(view)} scores={view} />
}

function idleDetail(view: DeviceView): string {
  if (view.phase === 'setup') return 'Waiting for the host to start the match.'
  if (view.phase === 'intro') return 'The host is explaining this round.'
  if (view.phase === 'final') return 'That is the match.'
  if (view.screen === 'spectate' && view.wall) {
    if (!view.wall.yours) return `${view.otherTeamName} is on the wall.`
    return 'The host is checking your connections - hands off.'
  }
  return 'Waiting for the host.'
}
