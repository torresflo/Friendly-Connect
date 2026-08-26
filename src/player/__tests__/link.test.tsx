// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, cleanup, fireEvent, render, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { Host } from '@/ui/routes/Host'
import { linkedRelay } from '@/companion/__tests__/link'
import { formatJoinHash } from '@/companion/protocol'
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
    // The setup panel switches from an invitation to a way back to the window.
    expect(host.getByRole('button', { name: /bring it to the front/i })).toBeDefined()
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
    fireEvent.keyDown(window, { key: ' ' }) // past the round's title card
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
    fireEvent.keyDown(window, { key: ' ' }) // past the round's title card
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
    fireEvent.keyDown(window, { key: ' ' }) // past the round's title card
    fireEvent.keyDown(window, { key: '1' })
    fireEvent.keyDown(window, { key: ' ' })

    const playerView = render(<PlayerScreen session={null} makeChannel={bus.make} />)
    const player = within(playerView.container)
    fireEvent.click(player.getByRole('button', { name: /^start$/i }))

    // A full snapshot, not a diff, so it opens straight onto the live board.
    expect(player.getByText('Ceres')).toBeDefined()
  })
})

describe('the join codes', () => {
  /** The device relay defers its socket by a macrotask, as the real one does. */
  const flush = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

  it('shows nothing until the host asks for team devices', () => {
    const { player, bus } = pair()
    expect(player!.queryByLabelText(/join link/i)).toBeNull()
    // A phone-free match never even puts the field on the wire.
    const last = bus.frames.filter((f) => (f as { t: string }).t === 'state').at(-1)
    expect(last).toMatchObject({ join: null })
  })

  it('puts a code per team on the projector once devices are on', async () => {
    const relay = linkedRelay()
    const bus = channelBus()
    const hostView = render(
      <Host
        game={game}
        onExit={() => {}}
        makeChannel={bus.make}
        makeTransport={() => relay.host}
      />,
    )
    const host = within(hostView.container)

    const playerView = render(<PlayerScreen session={null} makeChannel={bus.make} />)
    const player = within(playerView.container)
    fireEvent.click(player.getByRole('button', { name: /^start$/i }))

    fireEvent.click(host.getByRole('button', { name: /connect team devices/i }))
    await flush()
    act(() => relay.connect())
    await flush()

    // One scannable code per team, named so a team knows which is theirs.
    fireEvent.change(host.getByLabelText('Team A'), { target: { value: 'The Owls' } })
    expect(player.getByLabelText('Join link for The Owls')).toBeDefined()
    expect(player.getByLabelText('Join link for Team B')).toBeDefined()

    // The room code the host is reading out is up there with them.
    expect(player.getAllByText(relay.room).length).toBeGreaterThan(0)
  })

  it('sends where to point a phone, never the relay socket itself', async () => {
    const relay = linkedRelay()
    const bus = channelBus()
    const hostView = render(
      <Host
        game={game}
        onExit={() => {}}
        makeChannel={bus.make}
        makeTransport={() => relay.host}
      />,
    )
    const host = within(hostView.container)
    render(<PlayerScreen session={null} makeChannel={bus.make} />)

    fireEvent.click(host.getByRole('button', { name: /connect team devices/i }))
    await flush()
    act(() => relay.connect())
    await flush()

    const last = bus.frames.filter((f) => (f as { t: string }).t === 'state').at(-1) as {
      join: { room: string; origin: string } | null
    }
    expect(last.join).toMatchObject({ room: relay.room })
    expect(last.join!.origin).toMatch(/^https?:\/\//)
    // The hash a phone lands on is built on the player side from these two -
    // the envelope carries no per-slot links of its own.
    expect(JSON.stringify(last)).not.toContain(formatJoinHash(relay.room, 0))
  })

  it('takes the codes down once the match starts, so the board has the room', async () => {
    const relay = linkedRelay()
    const bus = channelBus()
    const hostView = render(
      <Host
        game={game}
        onExit={() => {}}
        makeChannel={bus.make}
        makeTransport={() => relay.host}
      />,
    )
    const host = within(hostView.container)
    const playerView = render(<PlayerScreen session={null} makeChannel={bus.make} />)
    const player = within(playerView.container)
    fireEvent.click(player.getByRole('button', { name: /^start$/i }))

    fireEvent.click(host.getByRole('button', { name: /connect team devices/i }))
    await flush()
    act(() => relay.connect())
    await flush()
    expect(player.getByLabelText(/join link for team a/i)).toBeDefined()

    fireEvent.click(host.getByRole('button', { name: /start the match/i }))
    expect(player.queryByLabelText(/join link/i)).toBeNull()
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
