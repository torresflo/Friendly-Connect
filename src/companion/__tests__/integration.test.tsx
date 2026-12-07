// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Host } from '@/ui/routes/Host'
import { channelBus } from '@/player/__tests__/fakeChannel'
import { parseGameFile } from '@/storage/file'
import type { GameFile } from '@/engine/schema'
import { DeviceApp } from '../device/DeviceApp'
import { linkedRelay } from './link'

/**
 * The whole loop, end to end: a real host screen and a real team device wired
 * together through a stand-in for the relay.
 *
 * Every other test in this folder checks one side in isolation. This is the
 * one that would notice if the two sides disagreed - a tap on the phone has to
 * travel through the protocol, the intent resolver, the real `matchReducer`,
 * the projection and back before anything shows up on either screen.
 */

function loadSample(): GameFile {
  const raw = readFileSync(join(process.cwd(), 'public', 'sample-game.oc.json'), 'utf8')
  const result = parseGameFile(raw)
  if (!result.ok) throw new Error(result.error)
  return result.game
}

const game = loadSample()

/** The device defers its socket by a macrotask, so microtasks are not enough. */
const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })

beforeAll(() => {
  window.HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined)
  window.HTMLMediaElement.prototype.pause = vi.fn()
  Object.defineProperty(document, 'fullscreenElement', { value: null, writable: true })
  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: { request: async () => ({ release: async () => {}, addEventListener: () => {} }) },
  })
})

afterEach(cleanup)

/**
 * Three screens share one document here, so every query has to be scoped to
 * its own container - the default `screen` queries would see all of them.
 */
type Screen = ReturnType<typeof within> & { root: HTMLElement }

function scoped(container: HTMLElement): Screen {
  return Object.assign(within(container), { root: container })
}

/**
 * Brings up a host with a phone per entry, on the slot named. Repeat a slot for
 * a team with several phones: `pairUp([0, 0])` sits two on team A.
 */
async function pairUp(slots: (0 | 1)[]) {
  const link = linkedRelay()

  const hostRender = render(
    <Host
      game={game}
      onExit={() => {}}
      makeTransport={() => link.host}
      makeChannel={channelBus().make}
    />,
  )
  const host = scoped(hostRender.container)

  fireEvent.click(host.getByRole('button', { name: /connect team devices/i }))
  await flush()
  act(() => link.connect())
  await flush()

  const phones = slots.map((slot) => {
    const view = render(
      <DeviceApp makeTransport={() => link.device(slot)} hash={`#K7QX-${slot}`} />,
    )
    return scoped(view.container)
  })
  await flush()
  act(() => link.connect())
  await flush()

  return { host, phones, link }
}

/** The tiles a phone is offering, which excludes the clear button. */
function tilesOn(phone: Screen): HTMLElement[] {
  return phone
    .queryAllByRole('button')
    .filter((button: HTMLElement) => !/clear selection/i.test(button.textContent ?? ''))
}

/** Drives the host from setup to a clue on the board. */
async function toFirstClue(host: Screen) {
  fireEvent.click(host.getByRole('button', { name: /start the match/i }))
  await flush()
  // Connections is introduced before it is played; Space opens it.
  fireEvent.keyDown(window, { key: ' ' })
  await flush()
  fireEvent.keyDown(window, { key: '1' })
  await flush()
  fireEvent.keyDown(window, { key: ' ' })
  await flush()
}

describe('a phone joining', () => {
  it('keeps both codes up once a phone arrives, so a teammate can follow it', async () => {
    const { host } = await pairUp([0])

    // The code is how the second and third phone join, so it outlives the first.
    expect(host.getAllByRole('img', { name: /join code for/i })).toHaveLength(2)
    expect(host.getByText('1 phone connected')).toBeTruthy()
    expect(host.getByText('No phones yet')).toBeTruthy()
  })

  it('counts a team’s phones, and says when it will take no more', async () => {
    const { host } = await pairUp([0, 0])
    expect(host.getByText('2 phones connected')).toBeTruthy()

    const { host: full } = await pairUp([1, 1, 1])
    expect(full.getByText('3 phones connected — full')).toBeTruthy()
  })

  it('turns a fourth phone away rather than pushing a teammate off', async () => {
    const { phones } = await pairUp([0, 0, 0, 0])

    expect(phones[3]!.getByText(/already has three phones/i)).toBeTruthy()
    // And the three who were there are untouched.
    for (const phone of phones.slice(0, 3)) {
      expect(phone.queryByText(/already has three phones/i)).toBeNull()
    }
  })

  it('shows a code for each team when nobody has joined', async () => {
    const { host } = await pairUp([])
    expect(host.getAllByRole('img', { name: /join code for/i })).toHaveLength(2)
    expect(host.getAllByText('No phones yet')).toHaveLength(2)
    // And the room code, for anyone whose camera will not cooperate.
    expect(host.getByText('K7QX')).toBeTruthy()
  })

  it('points the phone at the device page on a reachable address', async () => {
    const { host } = await pairUp([])
    expect(host.getByText(/192\.168\.1\.14.*device\.html#K7QX-0/)).toBeTruthy()
  })
})

describe('buzzing from the phone', () => {
  it('reaches the engine, so the host is offered the verdict buttons', async () => {
    const { host, phones } = await pairUp([0, 1])
    await toFirstClue(host)

    const buzzer = phones[0]!.getByRole('button', { name: 'Buzz' })
    expect(buzzer.getAttribute('data-state')).toBe('armed')

    fireEvent.pointerDown(buzzer)
    await flush()

    // 'buzzed' is the only stage that offers these, so the engine really got it.
    expect(host.getByRole('button', { name: /Correct \(\+/i })).toBeTruthy()
    // And the other phone is told, without the host touching anything.
    expect(phones[1]!.getByRole('button', { name: 'Buzz' }).textContent).toMatch(/buzzed in/i)
  })

  it('refuses the wrong team, tells them why, and leaves the match alone', async () => {
    const { host, phones } = await pairUp([0, 1])
    await toFirstClue(host)

    const buzzer = phones[1]!.getByRole('button', { name: 'Buzz' })
    expect(buzzer.getAttribute('data-state')).toBe('dead')
    expect(buzzer.textContent).toMatch(/not your question/i)

    // Prevention is not the whole story: a player who taps anyway gets told.
    fireEvent.pointerDown(buzzer)
    await flush()

    expect(phones[1]!.getByRole('button', { name: 'Buzz' }).getAttribute('data-state'))
      .toBe('rejected')
    expect(host.queryByRole('button', { name: /Correct \(\+/i })).toBeNull()
  })

  it('arms every phone on the team, and any of them can be the one to buzz', async () => {
    const { host, phones } = await pairUp([0, 0])
    await toFirstClue(host)

    // One projection, sent to the team - both phones are looking at it.
    for (const phone of phones) {
      expect(phone.getByRole('button', { name: 'Buzz' }).getAttribute('data-state')).toBe('armed')
    }

    // The second teammate is as able to buzz as the first.
    fireEvent.pointerDown(phones[1]!.getByRole('button', { name: 'Buzz' }))
    await flush()

    expect(host.getByRole('button', { name: /Correct \(\+/i })).toBeTruthy()
    for (const phone of phones) {
      expect(phone.getByRole('button', { name: 'Buzz' }).textContent).toMatch(/buzzed in/i)
    }
  })

  it('flashes a refusal on the phone that tapped and on no teammate’s', async () => {
    const { host, phones } = await pairUp([1, 1])
    await toFirstClue(host)

    // It is team A's question, so either of team B's phones is refused.
    fireEvent.pointerDown(phones[0]!.getByRole('button', { name: 'Buzz' }))
    await flush()

    expect(phones[0]!.getByRole('button', { name: 'Buzz' }).getAttribute('data-state'))
      .toBe('rejected')
    // A teammate's mistap is not this phone's business - and its nonce would
    // not have matched anyway, which is exactly the bug addressing prevents.
    expect(phones[1]!.getByRole('button', { name: 'Buzz' }).getAttribute('data-state'))
      .toBe('dead')
  })

  it('scores through the host, who is still the only judge', async () => {
    const { host, phones } = await pairUp([0])
    await toFirstClue(host)

    fireEvent.pointerDown(phones[0]!.getByRole('button', { name: 'Buzz' }))
    await flush()

    // Nothing has been scored yet - the host has not ruled.
    expect(host.getByLabelText('Team A score').textContent).toBe('0')

    fireEvent.keyDown(window, { key: 'c' })
    await flush()

    expect(host.getByLabelText('Team A score').textContent).toBe('5')
    // The phone learns the score from the same snapshot, not a separate path.
    expect(phones[0]!.getByLabelText('Team A score').textContent).toBe('5')
  })
})

describe('the wall on the phone', () => {
  /** Test mode is the quick way to reach round 3 without playing rounds 1-2. */
  async function reachWall(host: Screen) {
    fireEvent.keyDown(window, { key: 'd' })
    await flush()
    fireEvent.click(host.getByRole('button', { name: /^Connecting Wall$/ }))
    await flush()
    fireEvent.keyDown(window, { key: '1' })
    await flush()
    // The wall is picked but not up; the host puts the tiles on the board.
    fireEvent.keyDown(window, { key: ' ' })
    await flush()
  }

  it('puts sixteen tiles in the hands of the team whose wall it is', async () => {
    const { host, phones } = await pairUp([0, 1])
    fireEvent.click(host.getByRole('button', { name: /start the match/i }))
    await flush()
    await reachWall(host)

    expect(tilesOn(phones[0]!)).toHaveLength(16)
  })

  it('sends a tap through the engine and back, rather than lighting up locally', async () => {
    const { host, phones } = await pairUp([0])
    fireEvent.click(host.getByRole('button', { name: /start the match/i }))
    await flush()
    await reachWall(host)

    const phone = phones[0]!
    const first = tilesOn(phone)[0]!
    const text = first.textContent
    fireEvent.pointerDown(first)
    await flush()

    const selected = tilesOn(phone).filter((tile) => tile.getAttribute('data-selected') !== null)
    expect(selected).toHaveLength(1)
    expect(selected[0]!.textContent).toBe(text)
    // The host's own board agrees, because there is only one selection.
    expect(
      host
        .getAllByRole('button')
        .filter((b: HTMLElement) => b.getAttribute('data-selected') !== null),
    ).toHaveLength(1)
  })

  it('shows one selection on every phone of the team solving it', async () => {
    const { host, phones } = await pairUp([0, 0])
    fireEvent.click(host.getByRole('button', { name: /start the match/i }))
    await flush()
    await reachWall(host)

    // A tap on one teammate's phone is the team's, so it lands on both.
    const first = tilesOn(phones[0]!)[0]!
    const text = first.textContent
    fireEvent.pointerDown(first)
    await flush()

    for (const phone of phones) {
      const selected = tilesOn(phone).filter((tile) => tile.getAttribute('data-selected') !== null)
      expect(selected).toHaveLength(1)
      expect(selected[0]!.textContent).toBe(text)
    }
  })

  it('gives the other team a spectator screen with nothing to touch', async () => {
    const { host, phones } = await pairUp([0, 1])
    fireEvent.click(host.getByRole('button', { name: /start the match/i }))
    await flush()
    await reachWall(host)

    const other = phones[1]!
    expect(other.queryByRole('button', { name: /clear selection/i })).toBeNull()
    expect(other.getByText(/is on the wall/i)).toBeTruthy()
  })

  it('never puts a connection or a group id on either phone', async () => {
    const { host, phones } = await pairUp([0, 1])
    fireEvent.click(host.getByRole('button', { name: /start the match/i }))
    await flush()
    await reachWall(host)

    for (const phone of phones) {
      const html = phone.root.innerHTML
      for (const wall of game.rounds.walls) {
        for (const group of wall.groups) {
          expect(html).not.toContain(group.connection)
          expect(html).not.toContain(group.id)
        }
      }
    }
  })
})

describe('playing with no phones at all', () => {
  it('builds no transport unless the host asks for one', async () => {
    const built: string[] = []
    const view = render(
      <Host
        game={game}
        onExit={() => {}}
        makeChannel={channelBus().make}
        makeTransport={(url: string) => {
          built.push(url)
          throw new Error('the app must not reach for a socket on its own')
        }}
      />,
    )
    await flush()

    // Requirement 6: a phone-free match does not "fail gracefully" - it never tries.
    expect(built).toEqual([])
    expect(
      within(view.container).getByRole('button', { name: /connect team devices/i }),
    ).toBeTruthy()
  })

  it('plays a question through to a score on the keyboard alone', async () => {
    const view = render(<Host game={game} onExit={() => {}} makeChannel={channelBus().make} />)
    const host = scoped(view.container)

    fireEvent.click(host.getByRole('button', { name: /start the match/i }))
    await flush()
    fireEvent.keyDown(window, { key: ' ' }) // past the round's title card
    fireEvent.keyDown(window, { key: '1' })
    fireEvent.keyDown(window, { key: ' ' })
    fireEvent.keyDown(window, { key: 'b' })
    fireEvent.keyDown(window, { key: 'c' })
    await flush()

    expect(host.getByLabelText('Team A score').textContent).toBe('5')
  })
})

describe('in the desktop app', () => {
  const noUpdates = { onUpdateReady: () => () => {}, installUpdate: async () => {} }

  afterEach(() => {
    delete window.friendlyConnect
  })

  it('opens the server to the network only when phones are asked for, and before the socket', async () => {
    const order: string[] = []
    window.friendlyConnect = {
      ...noUpdates,
      openToLan: async () => {
        order.push('lan')
      },
    }
    const link = linkedRelay()
    const view = render(
      <Host
        game={game}
        onExit={() => {}}
        makeChannel={channelBus().make}
        makeTransport={() => {
          order.push('socket')
          return link.host
        }}
      />,
    )
    await flush()
    // Listening on the network is what makes Windows Firewall ask.
    expect(order).toEqual([])

    fireEvent.click(within(view.container).getByRole('button', { name: /connect team devices/i }))
    await flush()
    expect(order).toEqual(['lan', 'socket'])
  })

  it('says why when the network cannot be opened, and builds no socket', async () => {
    const built: string[] = []
    window.friendlyConnect = {
      ...noUpdates,
      openToLan: () => Promise.reject(new Error('EADDRINUSE')),
    }
    const view = render(
      <Host
        game={game}
        onExit={() => {}}
        makeChannel={channelBus().make}
        makeTransport={(url: string) => {
          built.push(url)
          throw new Error('no socket after a refusal')
        }}
      />,
    )
    const host = within(view.container)

    fireEvent.click(host.getByRole('button', { name: /connect team devices/i }))
    await flush()

    expect(built).toEqual([])
    expect(host.getByText(/could not open its port to the network/i)).toBeTruthy()
    expect(host.getByRole('button', { name: /connect team devices/i })).toBeTruthy()
  })
})
