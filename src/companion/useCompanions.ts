import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MatchAction, MatchState } from '@/engine/machine/types'
import { joinOrigins, relayUrl, type BrowserLocation, type JoinOrigin } from './lan'
import {
  parseDeviceMessage,
  parseServerFrame,
  PROTOCOL_VERSION,
  RELAY_PATH,
  type Addr,
  type ClientFrame,
  type HostMessage,
  type Nic,
  type Slot,
} from './protocol'
import { backoffDelay, webSocketTransport, type Transport } from './transport'
import { t } from '@/i18n'
import { desktop } from '@/desktop'
import { deviceView } from './view'
import { resolveIntent } from './intents'

/**
 * The host side of companion devices: one socket, two team slots, and a
 * snapshot pushed to each whenever what it may see changes.
 *
 * The rule that shapes this file is that **nothing happens until `start()` is
 * called**. A match played without phones opens no socket, sends no frame and
 * touches no network - it does not "fail gracefully", it never tries. That is
 * what keeps `play.test.tsx` free of mocks and lets a host who does not want
 * phones never meet a certificate warning.
 *
 * A slot holds a *list* of devices, but snapshots are still sent to the slot
 * and not to each of them: a team's phones all show the same screen, so the
 * view is projected once and the relay does the duplicating. Only a rejection
 * is addressed to one device, because only a rejection is about the tap rather
 * than about the team.
 */

export type DevicePresence = { addr: Addr; deviceId: string; since: number }

/** One entry per connected device, per team. Empty until phones arrive. */
export type DeviceList = [DevicePresence[], DevicePresence[]]

export type CompanionStatus = 'off' | 'connecting' | 'ready' | 'lost'

export type Companions = {
  status: CompanionStatus
  /** A one-line explanation when `status` is 'off' after an attempt. */
  note: string | null
  start: () => void
  stop: () => void
  room: string | null
  origins: JoinOrigin[]
  /** The chosen join origin, or null while there is nothing to choose from. */
  origin: string | null
  setOrigin: (origin: string) => void
  devices: DeviceList
}

const ORIGIN_KEY = 'companion.origin'
const ROOM_KEY = 'companion.room'
/** If no welcome arrives in this long, there is no relay on this origin. */
const HELLO_TIMEOUT_MS = 3000

function readLocation(): BrowserLocation {
  if (typeof window === 'undefined') return { protocol: 'http:', hostname: 'localhost', port: '' }
  const { protocol, hostname, port } = window.location
  return { protocol, hostname, port }
}

/** Storage is a convenience here, never a requirement - private mode may throw. */
function readStored(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStored(key: string, value: string | null) {
  try {
    if (value === null) window.sessionStorage.removeItem(key)
    else window.sessionStorage.setItem(key, value)
  } catch {
    // Nothing to do; the room simply will not survive a reload.
  }
}

export function useCompanions(
  state: MatchState,
  dispatch: (action: MatchAction) => void,
  makeTransport?: (url: string) => Transport,
): Companions {
  const [wanted, setWanted] = useState(false)
  const [status, setStatus] = useState<CompanionStatus>('off')
  const [note, setNote] = useState<string | null>(null)
  const [room, setRoom] = useState<string | null>(null)
  const [nics, setNics] = useState<Nic[]>([])
  const [chosenOrigin, setChosenOrigin] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(ORIGIN_KEY)
    } catch {
      return null
    }
  })
  const [devices, setDevices] = useState<DeviceList>(() => [[], []])

  /*
   * The socket callbacks must see the current match without the socket being
   * torn down and rebuilt every tick, so state travels by ref - the same shape
   * `useHotkeys` uses for its handler map.
   */
  const stateRef = useRef(state)
  stateRef.current = state
  const dispatchRef = useRef(dispatch)
  dispatchRef.current = dispatch
  /*
   * Held by ref for the same reason, and kept out of the socket effect's
   * dependencies: a caller passing an inline arrow would otherwise tear the
   * socket down and rebuild it on every render - once a second, once the
   * clock is running.
   */
  const makeTransportRef = useRef(makeTransport)
  makeTransportRef.current = makeTransport

  const transportRef = useRef<Transport | null>(null)
  /** Last snapshot sent per slot, serialised, so we only send real changes. */
  const lastSent = useRef<[string | null, string | null]>([null, null])
  const revs = useRef<[number, number]>([0, 0])

  const send = useCallback((frame: ClientFrame) => {
    transportRef.current?.send(frame)
  }, [])

  /** Without `addr` this reaches every phone on the team, which is the norm. */
  const sendTo = useCallback(
    (slot: Slot, body: HostMessage, addr?: Addr) => {
      send({ v: PROTOCOL_VERSION, kind: 'msg', to: slot, ...(addr ? { addr } : {}), body })
    },
    [send],
  )

  const start = useCallback(() => {
    setNote(null)
    setWanted(true)
  }, [])

  const stop = useCallback(() => {
    setWanted(false)
  }, [])

  /* ------------------------------------------------------- the socket */

  useEffect(() => {
    if (!wanted) {
      setStatus('off')
      return
    }

    let cancelled = false
    let attempt = 0
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    let helloTimer: ReturnType<typeof setTimeout> | undefined
    let welcomed = false

    const open = () => {
      if (cancelled) return
      setStatus('connecting')

      const url = relayUrl(readLocation(), RELAY_PATH)
      const transport = (makeTransportRef.current ?? webSocketTransport)(url)
      transportRef.current = transport
      // A reconnected device has no idea what we last sent it.
      lastSent.current = [null, null]
      // The relay replays a `joined` for everyone still in the room when the
      // host reclaims it, so presence has to start empty or it would double.
      setDevices([[], []])

      helloTimer = setTimeout(() => {
        if (cancelled || welcomed) return
        setStatus('off')
        setNote(t('companion.note.noRelay'))
        setWanted(false)
      }, HELLO_TIMEOUT_MS)

      transport.onStatus((next) => {
        if (cancelled) return
        if (next === 'open') {
          // Ask for the old code so a host reload does not invalidate the QR
          // already on screen, or strand devices that are still connected.
          const previous = readStored(ROOM_KEY)
          send({
            v: PROTOCOL_VERSION,
            kind: 'host-hello',
            ...(previous ? { room: previous } : {}),
          })
          return
        }
        // Closed or errored.
        transportRef.current = null
        if (welcomed) {
          setStatus('lost')
          retryTimer = setTimeout(open, backoffDelay(attempt++))
        }
      })

      transport.onFrame((raw) => {
        if (cancelled) return
        const frame = parseServerFrame(raw)
        if (!frame) return

        switch (frame.kind) {
          case 'welcome': {
            if (frame.role !== 'host') return
            welcomed = true
            attempt = 0
            clearTimeout(helloTimer)
            setStatus('ready')
            setRoom(frame.room)
            setNics(frame.nics)
            writeStored(ROOM_KEY, frame.room)
            return
          }
          case 'joined': {
            setDevices((current) => {
              const next: DeviceList = [[...current[0]], [...current[1]]]
              const seat = { addr: frame.addr, deviceId: frame.deviceId, since: Date.now() }
              const at = next[frame.slot].findIndex((device) => device.addr === frame.addr)
              if (at === -1) next[frame.slot].push(seat)
              else next[frame.slot][at] = seat
              return next
            })
            // A device that just arrived has nothing on screen yet. Its
            // teammates harmlessly receive the resend too.
            lastSent.current[frame.slot] = null
            return
          }
          case 'left': {
            setDevices((current) => {
              const next: DeviceList = [[...current[0]], [...current[1]]]
              next[frame.slot] = next[frame.slot].filter((device) => device.addr !== frame.addr)
              return next
            })
            return
          }
          case 'msg': {
            if (frame.from === 'host') return
            const message = parseDeviceMessage(frame.body)
            if (!message) return
            if (message.t === 'hello') {
              lastSent.current[frame.from] = null
              return
            }
            const outcome = resolveIntent(stateRef.current, frame.from, message)
            if (outcome.kind === 'dispatch') dispatchRef.current(outcome.action)
            else if (outcome.kind === 'reject') {
              // Back to the phone that tapped, and to nobody else: nonces are
              // per-device, so a teammate's would not even match this one.
              sendTo(
                frame.from,
                { t: 'reject', nonce: message.nonce, reason: outcome.reason },
                frame.addr,
              )
            }
            return
          }
          case 'error': {
            if (frame.reason === 'full') {
              setNote(t('companion.note.full'))
              setWanted(false)
            }
            return
          }
          default:
            return
        }
      })
    }

    /*
     * Deferred by a tick so StrictMode's throwaway first mount - which mounts,
     * unmounts and mounts again synchronously - never opens a socket at all.
     *
     * In the desktop app the server listens only on this machine until now:
     * opening it to the network is what makes Windows Firewall ask, so it
     * happens when phones are wanted and not before. In a browser there is
     * nothing to open and the socket goes up on the same tick as ever.
     */
    const boot = setTimeout(() => {
      const bridge = desktop()
      if (!bridge) return open()
      bridge.openToLan().then(open, () => {
        if (cancelled) return
        setNote(t('companion.note.lanFailed'))
        setWanted(false)
      })
    }, 0)

    return () => {
      cancelled = true
      clearTimeout(boot)
      clearTimeout(retryTimer)
      clearTimeout(helloTimer)
      transportRef.current?.close()
      transportRef.current = null
    }
  }, [wanted, send, sendTo])

  /* ---------------------------------------------------- the snapshots */

  useEffect(() => {
    if (status !== 'ready') return
    for (const slot of [0, 1] as const) {
      if (devices[slot].length === 0) continue
      // Projected once for the team, however many phones are sitting on it.
      const view = deviceView(state, slot)
      const serialised = JSON.stringify(view)
      // The clock ticks once a second, so this genuinely changes at ~1Hz plus
      // taps. A full snapshot each time is self-healing: a dropped frame is
      // corrected by the next tick rather than needing a resync protocol.
      if (serialised === lastSent.current[slot]) continue
      lastSent.current[slot] = serialised
      sendTo(slot, { t: 'state', rev: ++revs.current[slot], view })
    }
  }, [state, devices, status, sendTo])

  /* Tell the devices when the host leaves play mode, rather than just vanishing. */
  useEffect(() => {
    return () => {
      for (const slot of [0, 1] as const) {
        transportRef.current?.send({
          v: PROTOCOL_VERSION,
          kind: 'msg',
          to: slot,
          body: { t: 'bye' },
        })
      }
    }
  }, [])

  const origins = useMemo(() => joinOrigins(readLocation(), nics), [nics])

  const origin = useMemo(() => {
    if (chosenOrigin && origins.some((entry) => entry.origin === chosenOrigin)) return chosenOrigin
    return origins[0]?.origin ?? null
  }, [chosenOrigin, origins])

  const setOrigin = useCallback((next: string) => {
    setChosenOrigin(next)
    try {
      window.localStorage.setItem(ORIGIN_KEY, next)
    } catch {
      // A remembered choice is a nicety, not a requirement.
    }
  }, [])

  return { status, note, start, stop, room, origins, origin, setOrigin, devices }
}
