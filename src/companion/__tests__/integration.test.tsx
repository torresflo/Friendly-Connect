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

/** Brings up a host with phones connected for the given slots. */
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
  it('offers a QR code per team, and swaps it for a plate once one arrives', async () => {
    const { host } = await pairUp([0])

    // Team A is on a phone now; team B is still waiting to be scanned.
    expect(host.getByText(/phone connected/i)).toBeTruthy()
    expect(host.getAllByRole('img', { name: /join code for/i })).toHaveLength(1)
  })

  it('shows a code for each team when nobody has joined', async () => {
    const { host } = await pairUp([])
    expect(host.getAllByRole('img', { name: /join code for/i })).toHaveLength(2)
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
