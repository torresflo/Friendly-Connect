// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, cleanup, fireEvent, render, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { Host } from '@/ui/routes/Host'
import { parseGameFile } from '@/storage/file'
import type { GameFile } from '@/engine/schema'
import { PlayerScreen } from '../PlayerScreen'
import { channelBus } from './fakeChannel'

/**
 * The link between the two windows, as the windows themselves exercise it.
 *
 * `ui/__tests__/play.test.tsx` plays whole matches across the pair; this is the
 * narrower set - what crosses the wire, how often, and what happens when one
 * end goes away.
 */

function loadSample(): GameFile {
  const raw = readFileSync(join(process.cwd(), 'public', 'sample-game.oc.json'), 'utf8')
  const result = parseGameFile(raw)
  if (!result.ok) throw new Error(result.error)
  return result.game
}

const game = loadSample()

beforeAll(() => {
  window.HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined)
  window.HTMLMediaElement.prototype.pause = vi.fn()
  Object.defineProperty(document, 'fullscreenElement', { value: null, writable: true })
})

afterEach(cleanup)

function pair(options: { player?: boolean } = {}) {
  const bus = channelBus()
  const hostView = render(<Host game={game} onExit={() => {}} makeChannel={bus.make} />)
  const host = within(hostView.container)

  if (options.player === false) return { bus, host, hostView, player: null, playerView: null }

  const playerView = render(<PlayerScreen session={null} makeChannel={bus.make} />)
  const player = within(playerView.container)
  fireEvent.click(player.getByRole('button', { name: /^start$/i }))
  return { bus, host, hostView, player, playerView }
}

const kinds = (frames: unknown[]) => frames.map((frame) => (frame as { t: string }).t)

describe('the handshake', () => {
  it('says nothing at all until a player window asks', () => {
    const { bus } = pair({ player: false })
    // The host is up and the match is running; nobody is listening, so nothing
    // is broadcast. A projector-less rehearsal is silent on the wire.
    expect(bus.frames).toEqual([])
  })

  it('answers a hello with the game and then the state', () => {
    const { bus } = pair()
    expect(kinds(bus.frames)).toEqual(['hello', 'game', 'state'])
  })

  it('tells the host the room is watching', () => {
    const { host } = pair()
    expect(host.getByText(/player screen is on/i)).toBeDefined()
    // And the standing warning is gone.
    expect(host.queryByText(/the room sees nothing yet/i)).toBeNull()
  })

  it('warns while there is no player screen', () => {
    const { host } = pair({ player: false })
    expect(host.getByText(/the room sees nothing yet/i)).toBeDefined()
  })
})

describe('what crosses the wire', () => {
  it('sends the game exactly once, however much the match moves', () => {
    const { bus, host } = pair()
    fireEvent.click(host.getByRole('button', { name: /start the match/i }))
    fireEvent.keyDown(window, { key: '1' })
    fireEvent.keyDown(window, { key: ' ' })
    fireEvent.keyDown(window, { key: 'b' })
    fireEvent.keyDown(window, { key: 'c' })

    // Every one of those is a fresh snapshot, and none of them re-sends the
    // game file - which is by far the biggest thing in the state.
    expect(kinds(bus.frames).filter((t) => t === 'game')).toHaveLength(1)
    expect(kinds(bus.frames).filter((t) => t === 'state').length).toBeGreaterThan(4)
  })

  it('leaves the game file out of every snapshot', () => {
    const { bus, host } = pair()
    fireEvent.click(host.getByRole('button', { name: /start the match/i }))

    const states = bus.frames.filter((f) => (f as { t: string }).t === 'state')
    expect(states.length).toBeGreaterThan(0)
    for (const frame of states) {
      expect(frame).not.toHaveProperty('state.game')
    }
  })

  it('carries the mute, which is the host muting the room rather than itself', () => {
    const { bus, host, player } = pair()
    fireEvent.click(host.getByRole('button', { name: /start the match/i }))
    fireEvent.keyDown(window, { key: 'm' })

    const last = bus.frames.filter((f) => (f as { t: string }).t === 'state').at(-1)
    expect(last).toMatchObject({ muted: true })
    // The flag is the host's own reminder; the room is simply quiet.
    expect(host.getByText(/^muted$/i)).toBeDefined()
    expect(player!.queryByText(/^muted$/i)).toBeNull()
  })
})

describe('when one end goes away', () => {
  it('puts the board back to waiting when the host quits', () => {
    const { host, hostView, player } = pair()
    fireEvent.click(host.getByRole('button', { name: /start the match/i }))
    expect(player!.getByText(/choose a hieroglyph/i)).toBeDefined()

    act(() => hostView.unmount())
    expect(player!.getByText(/match ended/i)).toBeDefined()
    expect(player!.queryByText(/choose a hieroglyph/i)).toBeNull()
  })

  it('brings the warning back when the player window closes', () => {
    const { host, playerView } = pair()
    expect(host.queryByText(/the room sees nothing yet/i)).toBeNull()

    act(() => playerView!.unmount())
    expect(host.getByText(/the room sees nothing yet/i)).toBeDefined()
  })

  it('hands a player that arrives mid-match everything it needs', () => {
    const bus = channelBus()
    const hostView = render(<Host game={game} onExit={() => {}} makeChannel={bus.make} />)
    const host = within(hostView.container)

    // The whole first question is played with no room watching at all.
    fireEvent.click(host.getByRole('button', { name: /start the match/i }))
    fireEvent.keyDown(window, { key: '1' })
    fireEvent.keyDown(window, { key: ' ' })

    const playerView = render(<PlayerScreen session={null} makeChannel={bus.make} />)
    const player = within(playerView.container)
    fireEvent.click(player.getByRole('button', { name: /^start$/i }))

    // A full snapshot, not a diff, so it opens straight onto the live board.
    expect(player.getByText('Ceres')).toBeDefined()
  })
})

describe('two matches at once', () => {
  it('ignores a host on another session, so two tabs cannot cross', () => {
    const bus = channelBus()
    render(<Host game={game} onExit={() => {}} makeChannel={bus.make} />)
    const playerView = render(<PlayerScreen session="notmine" makeChannel={bus.make} />)
    const player = within(playerView.container)
    fireEvent.click(player.getByRole('button', { name: /^start$/i }))

    // The host answered a wildcard hello it never heard - this player named a
    // session, and no host has it.
    expect(player.getByText(/waiting for the host/i)).toBeDefined()
  })
})
