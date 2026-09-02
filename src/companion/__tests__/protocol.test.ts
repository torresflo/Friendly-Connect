import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  formatJoinHash,
  parseDeviceMessage,
  parseHostMessage,
  parseJoinHash,
  parseServerFrame,
  PROTOCOL_VERSION,
  RELAY_PATH,
} from '../protocol'

describe('server frames', () => {
  it('narrows a host welcome, keeping only well-formed nics', () => {
    const frame = parseServerFrame({
      v: 1,
      kind: 'welcome',
      role: 'host',
      room: 'K7QX',
      nics: [{ name: 'Wi-Fi', address: '192.168.1.14' }, { name: 'broken' }, 'nonsense'],
    })
    expect(frame).toEqual({
      v: 1,
      kind: 'welcome',
      role: 'host',
      room: 'K7QX',
      nics: [{ name: 'Wi-Fi', address: '192.168.1.14' }],
    })
  })

  it('narrows a device welcome, a join, a leave and a routed message', () => {
    expect(parseServerFrame({ v: 1, kind: 'welcome', role: 'device', room: 'K7QX', slot: 1 }))
      .toEqual({ v: 1, kind: 'welcome', role: 'device', room: 'K7QX', slot: 1 })
    expect(parseServerFrame({ v: 1, kind: 'joined', slot: 0, addr: 'd1', deviceId: 'abc' }))
      .toEqual({ v: 1, kind: 'joined', slot: 0, addr: 'd1', deviceId: 'abc' })
    expect(parseServerFrame({ v: 1, kind: 'left', slot: 1, addr: 'd2' }))
      .toEqual({ v: 1, kind: 'left', slot: 1, addr: 'd2' })
    expect(parseServerFrame({ v: 1, kind: 'msg', from: 0, addr: 'd1', body: { t: 'hello' } }))
      .toEqual({ v: 1, kind: 'msg', from: 0, addr: 'd1', body: { t: 'hello' } })
  })

  it('leaves `addr` off a message from the host, who has no seat', () => {
    expect(parseServerFrame({ v: 1, kind: 'msg', from: 'host', body: { t: 'bye' } }))
      .toEqual({ v: 1, kind: 'msg', from: 'host', body: { t: 'bye' } })
  })

  it('rejects a wrong version, an unknown kind and an impossible slot', () => {
    expect(parseServerFrame({ v: 99, kind: 'host-gone' })).toBeNull()
    expect(parseServerFrame({ v: 1, kind: 'nope' })).toBeNull()
    expect(parseServerFrame({ v: 1, kind: 'left', slot: 7, addr: 'd1' })).toBeNull()
    expect(parseServerFrame({ v: 1, kind: 'error', reason: 'made-up' })).toBeNull()
    expect(parseServerFrame(null)).toBeNull()
    expect(parseServerFrame('a string')).toBeNull()
  })

  it('rejects presence without an address, which could never be taken back', () => {
    expect(parseServerFrame({ v: 1, kind: 'joined', slot: 0, deviceId: 'abc' })).toBeNull()
    expect(parseServerFrame({ v: 1, kind: 'left', slot: 0 })).toBeNull()
  })
})

describe('device messages', () => {
  it('accepts the four intents', () => {
    expect(parseDeviceMessage({ t: 'hello' })).toEqual({ t: 'hello' })
    expect(parseDeviceMessage({ t: 'buzz', nonce: 3 })).toEqual({ t: 'buzz', nonce: 3 })
    expect(parseDeviceMessage({ t: 'clear', nonce: 4 })).toEqual({ t: 'clear', nonce: 4 })
    expect(parseDeviceMessage({ t: 'tile', tileId: 'g0:1', nonce: 5 }))
      .toEqual({ t: 'tile', tileId: 'g0:1', nonce: 5 })
  })

  it('refuses an intent missing its nonce or tile', () => {
    expect(parseDeviceMessage({ t: 'buzz' })).toBeNull()
    expect(parseDeviceMessage({ t: 'tile', nonce: 1 })).toBeNull()
    expect(parseDeviceMessage({ t: 'tile', tileId: 'x' })).toBeNull()
    expect(parseDeviceMessage({ t: 'shutdown', nonce: 1 })).toBeNull()
  })
})

describe('host messages', () => {
  it('accepts a snapshot, a reject and a goodbye', () => {
    const view = { slot: 0 } as never
    expect(parseHostMessage({ t: 'state', rev: 2, view })).toEqual({ t: 'state', rev: 2, view })
    expect(parseHostMessage({ t: 'reject', nonce: 1, reason: 'not-your-turn' }))
      .toEqual({ t: 'reject', nonce: 1, reason: 'not-your-turn' })
    expect(parseHostMessage({ t: 'bye' })).toEqual({ t: 'bye' })
  })

  it('refuses an unknown reject reason', () => {
    expect(parseHostMessage({ t: 'reject', nonce: 1, reason: 'because' })).toBeNull()
  })
})

describe('the join hash', () => {
  it('round-trips a room and slot', () => {
    expect(parseJoinHash(`#${formatJoinHash('K7QX', 1)}`)).toEqual({ room: 'K7QX', slot: 1 })
  })

  it('accepts a lowercased hash typed by hand, with or without the #', () => {
    expect(parseJoinHash('k7qx-0')).toEqual({ room: 'K7QX', slot: 0 })
    expect(parseJoinHash('#K7QX-0')).toEqual({ room: 'K7QX', slot: 0 })
  })

  it('refuses a malformed hash rather than guessing', () => {
    for (const bad of ['', '#', '#K7QX', '#K7QX-2', '#K7Q-0', '#K7QXY-0', '#K7QX-0-1']) {
      expect(parseJoinHash(bad)).toBeNull()
    }
  })
})

/**
 * The relay is untyped `.mjs` and cannot import this module, so it hard-codes
 * the envelope's field names. These assertions are the contract: rename
 * something in TypeScript and this fails here, rather than on a phone.
 */
describe('the contract with server/relay.mjs', () => {
  const relay = readFileSync(
    fileURLToPath(new URL('../../../server/relay.mjs', import.meta.url)),
    'utf8',
  )

  it('agrees on the protocol version', () => {
    expect(relay).toContain(`const PROTOCOL_VERSION = ${PROTOCOL_VERSION}`)
  })

  it('agrees on the relay path', () => {
    expect(relay).toContain(`path = '${RELAY_PATH}'`)
  })

  it('handles every client frame kind this module can send', () => {
    for (const kind of ['host-hello', 'device-hello', 'msg']) {
      expect(relay).toContain(`case '${kind}':`)
    }
  })

  it('emits every server frame kind this module can parse', () => {
    for (const kind of ['welcome', 'joined', 'left', 'host-gone', 'msg', 'error']) {
      expect(relay).toContain(`kind: '${kind}'`)
    }
  })

  it('emits only error reasons this module accepts', () => {
    const emitted = [...relay.matchAll(/fail\((?:\w|\.)+, '([a-z-]+)'\)/g)].map((m) => m[1])
    expect(emitted.length).toBeGreaterThan(0)
    for (const reason of emitted) {
      expect(parseServerFrame({ v: 1, kind: 'error', reason })).not.toBeNull()
    }
  })

  it('routes by the same device address this module sends', () => {
    // A team is a broadcast; `addr` is how one phone of it is named.
    expect(relay).toContain('frame.addr')
    expect(relay).toContain('socket.__addr')
    expect(relay).toContain('addr,')
  })

  it('caps a team at the number the host panel promises', () => {
    expect(relay).toContain('const MAX_DEVICES_PER_SLOT = 3')
  })

  it('never reads inside the opaque body', () => {
    // The relay may pass `body` through, but must never index into it.
    expect(relay).not.toMatch(/\bbody\s*\.\s*\w/)
    expect(relay).not.toMatch(/\bbody\s*\[/)
  })
})
