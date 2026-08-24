import { WebSocketServer } from 'ws'

/**
 * The companion relay: a dumb router between one host tab and up to two team
 * devices, grouped into a room.
 *
 * It reads exactly six fields - `v`, `kind`, `to`, `room`, `slot`, `deviceId` -
 * and NEVER looks inside `body`. It holds no game state: no scores, no phases,
 * no tiles. The host tab is the only place a match exists, and this file must
 * stay ignorant enough that a rule change in `src/engine/` can never require
 * editing it.
 *
 * It lives outside `src/` and stays untyped on purpose: it is dev tooling, not
 * part of the app bundle. `src/companion/__tests__/protocol.test.ts` asserts
 * the field names and version below, so renaming them in TypeScript fails
 * `npm test` rather than failing on a phone at quiz night.
 */

const PROTOCOL_VERSION = 1

/** No vowels (no accidental words) and no 0/O/1/I/L/U (no misread codes). */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ'
const CODE_LENGTH = 4
const MAX_ROOMS = 8
const MAX_PAYLOAD = 64 * 1024

/** How long a room survives its host, so a reload does not strand the devices. */
const REAP_AFTER_MS = 60_000
const SWEEP_EVERY_MS = 10_000

function makeCode(taken) {
  for (let attempt = 0; attempt < 200; attempt++) {
    let code = ''
    for (let i = 0; i < CODE_LENGTH; i++) {
      code += ALPHABET[Math.floor(Math.random() * ALPHABET.length)]
    }
    if (!taken.has(code)) return code
  }
  return null
}

function send(socket, frame) {
  if (socket && socket.readyState === socket.OPEN) {
    socket.send(JSON.stringify(frame))
  }
}

function fail(socket, reason) {
  send(socket, { v: PROTOCOL_VERSION, kind: 'error', reason })
}

/**
 * Attaches the relay to an existing HTTP server, sharing its port.
 *
 * Sharing the port is not a convenience: a browser shows no click-through
 * interstitial for a WebSocket handshake, so `wss://` to a second port with a
 * self-signed certificate fails silently with no way for anyone to accept it.
 * On the same port, the exception the phone already granted the page covers
 * the socket too.
 */
export function attachRelay(httpServer, { path = '/__companion', log } = {}) {
  /** code -> { host, devices: Map<0|1, WebSocket>, reapAt: number|null } */
  const rooms = new Map()
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD })

  const note = log ?? (() => {})

  const onUpgrade = (req, socket, head) => {
    let pathname
    try {
      pathname = new URL(req.url, 'http://localhost').pathname
    } catch {
      return
    }
    // Not ours. Return without destroying the socket so Vite's HMR listener -
    // which is also bound to `upgrade` on this server - still gets its turn.
    if (pathname !== path) return
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
  }

  httpServer.on('upgrade', onUpgrade)

  function roomOf(socket) {
    const code = socket.__room
    return code ? rooms.get(code) : undefined
  }

  function dropDevice(socket) {
    const room = roomOf(socket)
    if (!room || socket.__role !== 'device') return
    if (room.devices.get(socket.__slot) !== socket) return
    room.devices.delete(socket.__slot)
    send(room.host, { v: PROTOCOL_VERSION, kind: 'left', slot: socket.__slot })
  }

  function dropHost(socket) {
    const room = roomOf(socket)
    if (!room || room.host !== socket) return
    room.host = null
    room.reapAt = Date.now() + REAP_AFTER_MS
    for (const device of room.devices.values()) {
      send(device, { v: PROTOCOL_VERSION, kind: 'host-gone' })
    }
  }

  function handleHostHello(socket, frame) {
    // A reload asks for its old code back so the QR on screen stays valid.
    let code = typeof frame.room === 'string' ? frame.room : null
    const existing = code ? rooms.get(code) : undefined

    if (existing && existing.host && existing.host !== socket) {
      // Someone else holds it. Give this host a fresh room instead of a fight.
      code = null
    }

    let room = code ? rooms.get(code) : undefined

    if (!room) {
      if (rooms.size >= MAX_ROOMS) return fail(socket, 'full')
      code = code ?? makeCode(rooms)
      if (!code) return fail(socket, 'full')
      room = { host: null, devices: new Map(), reapAt: null }
      rooms.set(code, room)
    }

    room.host = socket
    room.reapAt = null
    socket.__room = code
    socket.__role = 'host'

    send(socket, {
      v: PROTOCOL_VERSION,
      kind: 'welcome',
      role: 'host',
      room: code,
      nics: listNics(),
    })

    // A reclaimed room may already have devices waiting on it.
    for (const [slot, device] of room.devices) {
      send(socket, {
        v: PROTOCOL_VERSION,
        kind: 'joined',
        slot,
        deviceId: device.__deviceId ?? '',
      })
    }
    note(`room ${code} opened`)
  }

  function handleDeviceHello(socket, frame) {
    const room = typeof frame.room === 'string' ? rooms.get(frame.room) : undefined
    if (!room) return fail(socket, 'no-room')
    if (frame.slot !== 0 && frame.slot !== 1) return fail(socket, 'bad-frame')

    // Re-scanning always wins. One device per team, and the newest is it -
    // that is the whole of "re-scanning replaces the device", with no branch.
    const previous = room.devices.get(frame.slot)
    if (previous && previous !== socket) {
      fail(previous, 'replaced')
      previous.__room = null
      previous.close()
    }

    socket.__room = frame.room
    socket.__role = 'device'
    socket.__slot = frame.slot
    socket.__deviceId = typeof frame.deviceId === 'string' ? frame.deviceId : ''
    room.devices.set(frame.slot, socket)

    send(socket, {
      v: PROTOCOL_VERSION,
      kind: 'welcome',
      role: 'device',
      room: frame.room,
      slot: frame.slot,
    })
    send(room.host, {
      v: PROTOCOL_VERSION,
      kind: 'joined',
      slot: frame.slot,
      deviceId: socket.__deviceId,
    })
    note(`room ${frame.room} slot ${frame.slot} joined`)
  }

  function handleMessage(socket, frame) {
    const room = roomOf(socket)
    if (!room) return fail(socket, 'no-room')

    const from = socket.__role === 'host' ? 'host' : socket.__slot
    // `body` is passed straight through by reference. Reading it would make
    // this file care about the rulebook, which is exactly what it must not do.
    const out = { v: PROTOCOL_VERSION, kind: 'msg', from, body: frame.body }

    if (frame.to === 'host') send(room.host, out)
    else if (frame.to === 0 || frame.to === 1) send(room.devices.get(frame.to), out)
    else fail(socket, 'bad-frame')
  }

  wss.on('connection', (socket) => {
    socket.__room = null
    socket.__role = null

    socket.on('message', (raw) => {
      let frame
      try {
        frame = JSON.parse(raw.toString())
      } catch {
        return fail(socket, 'bad-frame')
      }
      if (!frame || typeof frame !== 'object') return fail(socket, 'bad-frame')
      if (frame.v !== PROTOCOL_VERSION) return fail(socket, 'version')

      switch (frame.kind) {
        case 'host-hello':
          return handleHostHello(socket, frame)
        case 'device-hello':
          return handleDeviceHello(socket, frame)
        case 'msg':
          // A frame from a socket that never introduced itself is dropped, so
          // routing can only ever follow from a completed handshake.
          if (!socket.__role) return fail(socket, 'no-room')
          return handleMessage(socket, frame)
        default:
          return fail(socket, 'bad-frame')
      }
    })

    socket.on('close', () => {
      if (socket.__role === 'host') dropHost(socket)
      else if (socket.__role === 'device') dropDevice(socket)
    })

    socket.on('error', () => {})
  })

  const sweep = setInterval(() => {
    const now = Date.now()
    for (const [code, room] of rooms) {
      if (room.reapAt !== null && room.reapAt <= now) {
        for (const device of room.devices.values()) device.close()
        rooms.delete(code)
        note(`room ${code} reaped`)
      }
    }
  }, SWEEP_EVERY_MS)
  // Never hold the process open on our account.
  sweep.unref?.()

  return {
    close() {
      clearInterval(sweep)
      httpServer.off('upgrade', onUpgrade)
      for (const socket of wss.clients) socket.close()
      wss.close()
      rooms.clear()
    },
    /** Test seam. */
    get roomCount() {
      return rooms.size
    },
  }
}

/**
 * Set by `nics.mjs` at import time in the Vite plugin. Kept indirect so this
 * file can be exercised in a test without touching the network interfaces.
 */
let listNics = () => []

export function setNicSource(fn) {
  listNics = fn
}
