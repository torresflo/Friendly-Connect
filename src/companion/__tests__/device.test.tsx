// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { initMatch, matchReducer } from '@/engine/machine/match'
import type { MatchAction, MatchState } from '@/engine/machine/types'
import { makeGame, groupTileIds } from '@/engine/__tests__/fixture'
import { getLang, setLang, STORAGE_KEY } from '@/i18n'
import { DeviceApp } from '../device/DeviceApp'
import { PROTOCOL_VERSION, type ClientFrame, type HostMessage } from '../protocol'
import { deviceView } from '../view'
import { fakeTransport, type FakeTransport } from './fakeTransport'

const game = makeGame()

function run(state: MatchState, actions: MatchAction[]): MatchState {
  return actions.reduce(matchReducer, state)
}

/** On the first question of Connections, past the card that introduces it. */
function started(): MatchState {
  return run(initMatch(game), [
    { type: 'SET_TEST_MODE', enabled: true },
    { type: 'START_MATCH', firstTeam: 0 },
    { type: 'NEXT_ROUND' },
  ])
}

let fake: FakeTransport
let rev = 0

beforeAll(() => {
  // The device asks for a wake lock as soon as it is this team's turn.
  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: {
      request: async () => ({
        release: async () => {},
        addEventListener: () => {},
      }),
    },
  })
})

// There is no global jsdom setup in this project, so cleanup is explicit -
// the same way `ui/__tests__/play.test.tsx` does it.
afterEach(cleanup)

beforeEach(() => {
  fake = fakeTransport()
  rev = 0
})

/**
 * The device defers opening its socket by a macrotask, so StrictMode's
 * throwaway first mount never opens one. A microtask flush is not enough to
 * get past that - this has to yield to the timer queue.
 */
const flushTimers = () => new Promise((resolve) => setTimeout(resolve, 0))

/** Mounts the device and completes the handshake, as the relay would. */
async function mountDevice(slot: 0 | 1 = 0) {
  render(<DeviceApp makeTransport={() => fake} hash={`#K7QX-${slot}`} />)
  await act(async () => {
    await flushTimers()
  })
  await act(async () => {
    fake.setStatus('open')
  })
  await act(async () => {
    fake.push({ v: PROTOCOL_VERSION, kind: 'welcome', role: 'device', room: 'K7QX', slot })
  })
}

/** Pushes the projection of a real match state, as the host would. */
async function pushState(state: MatchState, slot: 0 | 1 = 0) {
  await act(async () => {
    fake.push({
      v: PROTOCOL_VERSION,
      kind: 'msg',
      from: 'host',
      body: { t: 'state', rev: ++rev, view: deviceView(state, slot) } satisfies HostMessage,
    })
  })
}

/** The bodies the device sent to the host, unwrapped from their envelopes. */
function sentBodies(): unknown[] {
  return fake.sent
    .filter((frame): frame is ClientFrame & { kind: 'msg' } => {
      return typeof frame === 'object' && frame !== null && (frame as ClientFrame).kind === 'msg'
    })
    .map((frame) => frame.body)
}

describe('joining', () => {
  it('claims its team from the URL hash, with no join flow to walk through', async () => {
    await mountDevice(1)
    expect(fake.sent[0]).toEqual({
      v: 1,
      kind: 'device-hello',
      room: 'K7QX',
      slot: 1,
      deviceId: expect.any(String),
    })
  })

  it('refuses a link it cannot read rather than guessing a team', async () => {
    render(<DeviceApp makeTransport={() => fake} hash="#nonsense" />)
    expect(await screen.findByText(/not a team link/i)).toBeTruthy()
    expect(fake.sent).toHaveLength(0)
  })

  it('asks the host for a snapshot once it is welcomed', async () => {
    await mountDevice()
    expect(sentBodies()).toContainEqual({ t: 'hello' })
  })

  it('stops trying once this phone has reconnected somewhere else', async () => {
    await mountDevice()
    await act(async () => {
      fake.push({ v: PROTOCOL_VERSION, kind: 'error', reason: 'replaced' })
    })
    expect(screen.getByText(/reconnected elsewhere/i)).toBeTruthy()
  })

  it('stops trying, rather than retrying forever, when the team is full', async () => {
    await mountDevice()
    await act(async () => {
      fake.push({ v: PROTOCOL_VERSION, kind: 'error', reason: 'full' })
    })
    // Nothing this phone does will change the answer, so it says what will.
    expect(screen.getByText(/already has three phones/i)).toBeTruthy()
    expect(screen.getByText(/ask a teammate to close theirs/i)).toBeTruthy()
  })

  it('waits, rather than failing, when the room is not open yet', async () => {
    await mountDevice()
    await act(async () => {
      fake.push({ v: PROTOCOL_VERSION, kind: 'error', reason: 'no-room' })
    })
    expect(screen.getByText(/waiting for the host/i)).toBeTruthy()
  })

  it('says so when the host closes the match', async () => {
    await mountDevice()
    await pushState(started())
    await act(async () => {
      fake.push({ v: PROTOCOL_VERSION, kind: 'host-gone' })
    })
    expect(screen.getByText(/closed the match/i)).toBeTruthy()
  })
})

describe('the buzzer', () => {
  const revealing = () =>
    run(started(), [{ type: 'PICK_GLYPH', glyph: 'two-reeds' }, { type: 'REVEAL_NEXT' }])

  it('offers a live buzzer to the team whose question it is', async () => {
    await mountDevice(0)
    await pushState(revealing(), 0)

    const button = screen.getByRole('button', { name: 'Buzz' })
    expect(button.textContent).toBe('BUZZ')
    expect(button.getAttribute('data-state')).toBe('armed')

    fireEvent.pointerDown(button)
    expect(sentBodies()).toContainEqual({ t: 'buzz', nonce: 1 })
  })

  it('shows the other team a dead button that says why', async () => {
    await mountDevice(1)
    await pushState(revealing(), 1)

    const button = screen.getByRole('button', { name: 'Buzz' })
    expect(button.getAttribute('data-state')).toBe('dead')
    expect(button.textContent).toMatch(/not your question/i)
  })

  it('explains a rejected tap instead of swallowing it', async () => {
    await mountDevice(1)
    await pushState(revealing(), 1)

    // Prevention is not enough: a player who taps anyway deserves an answer.
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Buzz' }))
    expect(sentBodies()).toContainEqual({ t: 'buzz', nonce: 1 })

    await act(async () => {
      fake.push({
        v: PROTOCOL_VERSION,
        kind: 'msg',
        from: 'host',
        body: { t: 'reject', nonce: 1, reason: 'not-your-turn' } satisfies HostMessage,
      })
    })

    const button = screen.getByRole('button', { name: 'Buzz' })
    expect(button.getAttribute('data-state')).toBe('rejected')
    expect(button.textContent).toMatch(/not your question/i)
  })

  it('ignores a rejection meant for a different tap', async () => {
    await mountDevice(0)
    await pushState(revealing(), 0)
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Buzz' }))

    await act(async () => {
      fake.push({
        v: PROTOCOL_VERSION,
        kind: 'msg',
        from: 'host',
        body: { t: 'reject', nonce: 99, reason: 'too-early' } satisfies HostMessage,
      })
    })
    expect(screen.getByRole('button', { name: 'Buzz' }).getAttribute('data-state')).not.toBe(
      'rejected',
    )
  })

  it('shows who holds the buzz once one lands', async () => {
    const buzzed = run(revealing(), [{ type: 'BUZZ', team: 0 }])
    await mountDevice(0)
    await pushState(buzzed, 0)
    expect(screen.getByRole('button', { name: 'Buzz' }).textContent).toMatch(/you buzzed in/i)
  })

  it('names the opposition on the loser\'s screen', async () => {
    const buzzed = run(revealing(), [{ type: 'BUZZ', team: 0 }])
    await mountDevice(1)
    await pushState(buzzed, 1)
    const button = screen.getByRole('button', { name: 'Buzz' })
    expect(button.textContent).toContain(buzzed.teams[0].name)
  })
})

describe('the wall', () => {
  function atWall(): MatchState {
    return run(started(), [
      { type: 'GO_TO_ROUND', round: 'wall', firstTeam: 0 },
      { type: 'PICK_WALL', glyph: 'lion' },
      { type: 'REVEAL_WALL' },
    ])
  }

  it('puts sixteen tiles in the owning team\'s hands', async () => {
    await mountDevice(0)
    await pushState(atWall(), 0)

    const tiles = screen.getAllByRole('button').filter((b) => b.textContent?.startsWith('wall0-'))
    expect(tiles).toHaveLength(16)
  })

  it('sends a tap by board position, never by the engine\'s tile id', async () => {
    const state = atWall()
    await mountDevice(0)
    await pushState(state, 0)

    const first = screen.getAllByRole('button').find((b) => b.textContent?.startsWith('wall0-'))!
    fireEvent.pointerDown(first)

    const tap = sentBodies().find(
      (body): body is { t: 'tile'; tileId: string } =>
        typeof body === 'object' && body !== null && (body as { t?: string }).t === 'tile',
    )
    expect(tap).toBeDefined()
    // A board position, not `wall0-g0:2` - which would hand over the grouping.
    expect(tap!.tileId).toMatch(/^\d+$/)
  })

  it('shows the other team a spectator screen, not a playable wall', async () => {
    await mountDevice(1)
    await pushState(atWall(), 1)
    expect(screen.queryByRole('button', { name: /clear selection/i })).toBeNull()
    expect(screen.getByText(new RegExp(`${started().teams[0].name} is on the wall`, 'i'))).toBeTruthy()
  })

  it('never renders a connection or a group id, even with rows resolved', async () => {
    const solved = run(atWall(), [
      ...groupTileIds(game, 0, 0).map((tileId): MatchAction => ({ type: 'SELECT_TILE', tileId })),
    ])
    await mountDevice(0)
    await pushState(solved, 0)

    const html = document.body.innerHTML
    // The projection test proves the wire is clean; this proves the renderer
    // does not put anything back.
    for (const group of game.rounds.walls[0].groups) {
      expect(html).not.toContain(group.connection)
      expect(html).not.toContain(group.id)
    }
  })

  it('reflects the host\'s selection rather than guessing locally', async () => {
    const state = atWall()
    const selected = matchReducer(state, { type: 'SELECT_TILE', tileId: state.wall!.tiles[0]!.id })

    await mountDevice(0)
    await pushState(selected, 0)

    await waitFor(() => {
      const lit = screen.getAllByRole('button').filter((b) => b.getAttribute('data-selected'))
      expect(lit).toHaveLength(1)
      expect(lit[0]!.textContent).toBe(state.wall!.tiles[0]!.text)
    })
  })
})

describe('idle screens', () => {
  it('waits quietly before the match starts', async () => {
    await mountDevice(0)
    await pushState(initMatch(game), 0)
    expect(screen.getByText(/waiting for the host to start/i)).toBeTruthy()
  })

  it('shows both scores throughout', async () => {
    const scored = run(started(), [{ type: 'ADJUST_SCORE', team: 0, delta: 3 }])
    await mountDevice(0)
    await pushState(scored, 0)
    expect(screen.getByLabelText(`${scored.teams[0].name} score`).textContent).toBe('3')
    expect(screen.getByLabelText(`${scored.teams[1].name} score`).textContent).toBe('0')
  })

  it('drops a snapshot that arrives out of order', async () => {
    await mountDevice(0)
    const scored = run(started(), [{ type: 'ADJUST_SCORE', team: 0, delta: 7 }])
    await pushState(scored, 0)

    await act(async () => {
      fake.push({
        v: PROTOCOL_VERSION,
        kind: 'msg',
        from: 'host',
        // An older rev than the one already applied.
        body: { t: 'state', rev: 0, view: deviceView(started(), 0) } satisfies HostMessage,
      })
    })
    expect(screen.getByLabelText(`${scored.teams[0].name} score`).textContent).toBe('7')
  })
})

describe('language', () => {
  it('follows the host’s language, without saving it as this phone’s own choice', async () => {
    // The host is French; this phone, a separate browser, is English.
    setLang('fr', { persist: false })
    const view = deviceView(started(), 0)
    setLang('en', { persist: false })
    localStorage.removeItem(STORAGE_KEY)

    await mountDevice()
    await act(async () => {
      fake.push({
        v: PROTOCOL_VERSION,
        kind: 'msg',
        from: 'host',
        body: { t: 'state', rev: ++rev, view } satisfies HostMessage,
      })
    })

    expect(await screen.findByLabelText('Buzzer')).toBeTruthy()
    expect(getLang()).toBe('fr')
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  })
})
