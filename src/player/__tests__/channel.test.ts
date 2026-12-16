import { describe, expect, it } from 'vitest'
import {
  ANY_SESSION,
  addressesHost,
  isRealSession,
  newSession,
  parseHostFrame,
  parsePlayerFrame,
  sessionFromHash,
} from '../channel'
import { channelBus } from './fakeChannel'

/**
 * The wire itself. The frames are hand-parsed, so this is what stands in for a
 * schema: anything malformed is dropped rather than half-applied, and every
 * frame is matched against a session before it is believed.
 */

describe('host frames', () => {
  it('accepts the three it knows', () => {
    expect(parseHostFrame({ t: 'game', session: 'abc', game: { id: 'g' } })).toMatchObject({
      t: 'game',
      session: 'abc',
    })
    expect(
      parseHostFrame({ t: 'state', session: 'abc', rev: 3, muted: true, state: { phase: 'setup' } }),
    ).toMatchObject({ t: 'state', rev: 3, muted: true })
    expect(parseHostFrame({ t: 'bye', session: 'abc' })).toEqual({ t: 'bye', session: 'abc' })
  })

  it('drops anything without a session, so a stray post cannot be believed', () => {
    expect(parseHostFrame({ t: 'bye' })).toBeNull()
    expect(parseHostFrame({ t: 'bye', session: '' })).toBeNull()
    expect(parseHostFrame({ t: 'bye', session: 7 })).toBeNull()
  })

  it('drops anything malformed', () => {
    expect(parseHostFrame(null)).toBeNull()
    expect(parseHostFrame('bye')).toBeNull()
    expect(parseHostFrame({ t: 'nope', session: 'abc' })).toBeNull()
    expect(parseHostFrame({ t: 'game', session: 'abc' })).toBeNull()
    // A state frame with no rev, or no state, is not a state frame.
    expect(parseHostFrame({ t: 'state', session: 'abc', state: {} })).toBeNull()
    expect(parseHostFrame({ t: 'state', session: 'abc', rev: 1 })).toBeNull()
  })

  it('reads a missing sound test as none', () => {
    const frame = { t: 'state', session: 'a', rev: 1, state: {} }
    expect(parseHostFrame(frame)).toMatchObject({ soundTest: false })
    expect(parseHostFrame({ ...frame, soundTest: true })).toMatchObject({ soundTest: true })
  })

  it('reads a missing mute as unmuted rather than refusing the frame', () => {
    expect(parseHostFrame({ t: 'state', session: 'a', rev: 1, state: {} })).toMatchObject({
      muted: false,
    })
  })
})

describe('player frames', () => {
  it('accepts hello and gone, and nothing else', () => {
    expect(parsePlayerFrame({ t: 'hello', session: 'a' })).toEqual({ t: 'hello', session: 'a' })
    expect(parsePlayerFrame({ t: 'gone', session: 'a' })).toEqual({ t: 'gone', session: 'a' })
    expect(parsePlayerFrame({ t: 'state', session: 'a' })).toBeNull()
  })
})

describe('sessions', () => {
  it('reads one out of a URL hash, and rejects a hash that is not one', () => {
    expect(sessionFromHash('#a1b2c3')).toBe('a1b2c3')
    expect(sessionFromHash('a1b2c3')).toBe('a1b2c3')
    expect(sessionFromHash('')).toBeNull()
    expect(sessionFromHash('#')).toBeNull()
    expect(sessionFromHash('#not-a-session')).toBeNull()
  })

  it('never mints one a wildcard could impersonate', () => {
    for (let i = 0; i < 200; i++) {
      const session = newSession()
      expect(isRealSession(session)).toBe(true)
      expect(session).not.toBe(ANY_SESSION)
    }
  })

  it('lets a host answer its own player, and one that does not know who to ask', () => {
    expect(addressesHost({ t: 'hello', session: 'mine' }, 'mine')).toBe(true)
    expect(addressesHost({ t: 'hello', session: ANY_SESSION }, 'mine')).toBe(true)
    // Two host tabs must not answer each other's windows.
    expect(addressesHost({ t: 'hello', session: 'theirs' }, 'mine')).toBe(false)
  })
})

describe('the bus', () => {
  it('never delivers a frame back to the channel that posted it', () => {
    const bus = channelBus()
    const a = bus.make()
    const b = bus.make()

    const heardByA: unknown[] = []
    const heardByB: unknown[] = []
    a.onFrame((frame) => heardByA.push(frame))
    b.onFrame((frame) => heardByB.push(frame))

    a.post({ t: 'bye', session: 'x' })
    expect(heardByA).toEqual([])
    expect(heardByB).toEqual([{ t: 'bye', session: 'x' }])
  })

  it('goes quiet once closed, in both directions', () => {
    const bus = channelBus()
    const a = bus.make()
    const b = bus.make()
    const heard: unknown[] = []
    b.onFrame((frame) => heard.push(frame))

    b.close()
    a.post({ t: 'bye', session: 'x' })
    expect(heard).toEqual([])
  })
})
