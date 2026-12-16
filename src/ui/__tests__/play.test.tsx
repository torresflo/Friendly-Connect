// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, within } from '@testing-library/react'
import { Host } from '../routes/Host'
import { PlayerScreen } from '@/player/PlayerScreen'
import { channelBus } from '@/player/__tests__/fakeChannel'
import { timerFillFraction } from '../play/ClueSetRound'
import { parseGameFile } from '@/storage/file'
import { missingVowelsDisplay } from '@/engine/vowels'
import { formatClock } from '@/engine/machine/match'
import { setLang } from '@/i18n'
import { roundIntro } from '@/i18n/names'
import {
  CLUE_SET_SECONDS,
  MISSING_VOWELS_CLUE_WARN_SECONDS,
  MISSING_VOWELS_SECONDS,
  WALL_SECONDS,
} from '@/engine/scoring'
import type { GameFile } from '@/engine/schema'

/**
 * A match driven the way a host drives one - across both screens at once.
 *
 * A match is two windows now: the host's console, where every button is, and
 * the player screen the room watches, where the sound is. `renderMatch()` puts
 * both into this one jsdom over a stand-in for the BroadcastChannel, so every
 * test below is an end-to-end of the pair. That is the point: the interesting
 * failures are the ones where the host presses something and the room does not
 * see it - or worse, where the room sees something it should not.
 *
 * `host` and `player` are scoped queries. Which one an assertion uses is the
 * assertion: `player.queryByText(answer)` being null is a real claim about what
 * the audience can see, and on the host screen the same text is always there.
 */

function loadSample(): GameFile {
  const raw = readFileSync(join(process.cwd(), 'public', 'sample-game.oc.json'), 'utf8')
  const result = parseGameFile(raw)
  if (!result.ok) throw new Error(result.error)
  return result.game
}

const game = loadSample()

/**
 * The sample game with its first Connections question turned into music: same
 * hieroglyph, same answer, four clues that are recordings rather than words.
 *
 * Nothing in the sample is music and nothing should be - a `.oc.json` carries
 * its audio inline as a data URL, and four real tracks would be megabytes of
 * base64 checked into the repo - so the one music question the tests need is
 * built here, out of URLs short enough to read in the audio log.
 */
function musicGame(): GameFile {
  const [first, ...rest] = game.rounds.connections
  // Captioned, because a track the room could not place is the case the
  // caption exists for - it is the only thing that ever says what it was.
  const clues = [1, 2, 3, 4].map((n) => ({
    dataUrl: `data:audio/mpeg;base64,track-${n}`,
    caption: `Track ${n}`,
  }))
  /*
   * And the first Sequences question, which is the only question in the game
   * with a card the room never hears while it is being played: the fourth.
   */
  const [firstSequence, ...restSequences] = game.rounds.sequences
  const sequenceClues = [1, 2, 3].map((n) => ({
    dataUrl: `data:audio/mpeg;base64,seq-${n}`,
    caption: `Seq ${n}`,
  }))
  return {
    ...game,
    rounds: {
      ...game.rounds,
      connections: [{ ...first!, kind: 'audio', clues }, ...rest],
      sequences: [
        {
          ...firstSequence!,
          kind: 'audio',
          clues: sequenceClues,
          fourth: { dataUrl: 'data:audio/mpeg;base64,seq-4', caption: 'Seq 4' },
        },
        ...restSequences,
      ],
    },
  } as GameFile
}

/**
 * What the speakers were asked to do, oldest first: `play music45.mp3`,
 * `pause buzzer.mp3`. jsdom implements neither method, so the stubs that keep
 * useSound alive here double as the only window onto what it asked for.
 */
const audioLog: string[] = []

function trackOf(element: HTMLMediaElement): string {
  const src = element.src
  // A clue's own audio is a data URL out of the game file rather than a file
  // under public/assets, so name it by its payload and the log stays readable.
  if (src.startsWith('data:')) return src.slice(src.lastIndexOf(',') + 1)
  return src.split('/').pop() ?? ''
}

/** Reads the log and empties it, so each assertion covers one host action. */
function audioSince(): string[] {
  const entries = [...audioLog]
  audioLog.length = 0
  return entries
}

beforeAll(() => {
  window.HTMLMediaElement.prototype.play = vi.fn(function (this: HTMLMediaElement) {
    audioLog.push(`play ${trackOf(this)}`)
    return Promise.resolve()
  })
  window.HTMLMediaElement.prototype.pause = vi.fn(function (this: HTMLMediaElement) {
    audioLog.push(`pause ${trackOf(this)}`)
  })
  Object.defineProperty(document, 'fullscreenElement', { value: null, writable: true })
})

afterEach(cleanup)
// Emptied on the way in rather than on the way out: unmounting stops the
// music, and that pause lands after the last test's afterEach has run.
beforeEach(() => {
  audioLog.length = 0
})

type Queries = ReturnType<typeof within>

/** The two screens of one match, wired together as two windows would be. */
let host: Queries
let player: Queries

/**
 * Renders the host console and the player screen onto one bus.
 *
 * The host goes up first so its channel is listening when the player says
 * hello, and the player's splash is pressed straight away - in a real room that
 * press is what unlocks the audio, and here it is what puts the board up.
 */
function renderMatch(options: { skipStart?: boolean; game?: GameFile } = {}) {
  const bus = channelBus()

  const hostView = render(
    <Host game={options.game ?? game} onExit={() => {}} makeChannel={bus.make} />,
  )
  host = within(hostView.container)

  const playerView = render(<PlayerScreen session={null} makeChannel={bus.make} />)
  player = within(playerView.container)

  if (!options.skipStart) {
    fireEvent.click(player.getByRole('button', { name: /^start$/i }))
  }
  return { bus, host, player }
}

/** Presses a host-bar or host-panel button. Every interaction is one of these. */
function click(name: RegExp) {
  fireEvent.click(host.getByRole('button', { name }))
}

/**
 * Leaves the card that introduces a round, opening the round behind it.
 *
 * Every round in the running order is reached through one of these, so a test
 * that plays a match presses it four times. Space, because that is where the
 * host's "on with it" always is - and it is the only button on that screen.
 */
function startRound() {
  fireEvent.keyDown(window, { key: ' ' })
}

/**
 * A tile on the host's grid - the only place tiles are pressed. Its accessible
 * name is just the clue: the connection labels test mode grows belong to the
 * projected board, not to this one.
 */
function tile(clue: string) {
  return host.getByRole('button', { name: clue })
}

/**
 * A wall tile on the projected board: the cell, not the word inside it. The
 * clue is fitted to the tile rather than sized, so it sits in a measuring box
 * of its own - which puts the tile two steps up from the text.
 */
function projectedTile(clue: string): HTMLElement {
  const tile = player.getByText(clue).parentElement?.parentElement
  if (!tile) throw new Error(`no tile on the board for ${clue}`)
  return tile
}

/** The board cell an element sits in: the timer slot's card plus its card. */
function cellOf(element: HTMLElement): HTMLElement {
  const cell = element.parentElement?.parentElement
  if (!cell) throw new Error('that element is not in a board cell')
  return cell
}

describe('play mode', () => {
  it('opens on the setup screen', () => {
    renderMatch()
    expect(host.getByText('Sample Game')).toBeDefined()
    expect(host.getByRole('button', { name: /start the match/i })).toBeDefined()
  })

  it('runs a Connections question from pick to answer', () => {
    renderMatch()
    click(/start the match/i)
    startRound()

    // The hieroglyph picker.
    expect(player.getByText(/choose a hieroglyph/i)).toBeDefined()
    click(/two reeds/i)

    // First clue, worth five. Nobody can be marked right until they buzz.
    click(/reveal first clue/i)
    expect(player.getByText('Ceres')).toBeDefined()
    expect(host.queryByRole('button', { name: /correct/i })).toBeNull()
    expect(host.getByRole('button', { name: /buzz \(\+5\)/i })).toBeDefined()

    // A second clue drops it to three, and the buzz freezes it there.
    click(/next clue/i)
    expect(player.getByText('Pallas')).toBeDefined()
    click(/buzz \(\+3\)/i)
    expect(host.queryByRole('button', { name: /next clue/i })).toBeNull()
    click(/correct \(\+3\)/i)

    expect(player.getByText('The first four asteroids to be discovered')).toBeDefined()
    expect(host.getByLabelText('Team A score').textContent).toBe('3')
  })

  it('shows every clue to the opposition after a wrong buzz', () => {
    renderMatch()
    click(/start the match/i)
    startRound()
    click(/two reeds/i)
    click(/reveal first clue/i)
    click(/buzz \(\+5\)/i)
    click(/wrong$/i)

    // The whole board goes up, and the answer is still under wraps.
    for (const clue of ['Ceres', 'Pallas', 'Juno', 'Vesta']) {
      expect(player.getByText(clue)).toBeDefined()
    }
    expect(player.queryByText('The first four asteroids to be discovered')).toBeNull()
    expect(host.getByRole('button', { name: /bonus correct/i })).toBeDefined()
  })

  it('keeps the clock in the header, and off the picker', () => {
    renderMatch()
    click(/start the match/i)
    startRound()

    // No question up yet, so no clock.
    expect(player.queryByText(formatClock(CLUE_SET_SECONDS))).toBeNull()

    click(/two reeds/i)
    expect(player.getByText(formatClock(CLUE_SET_SECONDS)).closest('header')).not.toBeNull()
  })

  it('shows the clock and the value of the question on the newest clue', () => {
    renderMatch()
    click(/start the match/i)
    startRound()
    click(/two reeds/i)

    // Nothing revealed yet, so there is no clock riding on a clue.
    expect(player.queryByRole('progressbar')).toBeNull()

    click(/reveal first clue/i)
    const bar = player.getByRole('progressbar')
    expect(bar.getAttribute('aria-valuenow')).toBe(String(CLUE_SET_SECONDS))
    expect(bar.textContent).toMatch(/5 points/i)

    // The second clue takes the bar with it, and the value drops.
    click(/next clue/i)
    expect(player.getByRole('progressbar').textContent).toMatch(/3 points/i)

    // The buzz holds it at three; the bonus reads one; the answer clears it.
    click(/buzz \(\+3\)/i)
    expect(player.getByRole('progressbar').textContent).toMatch(/3 points/i)
    click(/wrong$/i)
    expect(player.getByRole('progressbar').textContent).toMatch(/1 point/i)
    click(/no bonus/i)
    expect(player.queryByRole('progressbar')).toBeNull()
  })

  it('moves the points plate onto the "?" for a Sequences bonus', () => {
    renderMatch()
    click(/start the match/i)
    startRound()

    // Play Connections out so Sequences opens.
    for (let question = 0; question < 6; question++) {
      fireEvent.keyDown(window, { key: String(question + 1) })
      fireEvent.keyDown(window, { key: ' ' }) // reveal
      fireEvent.keyDown(window, { key: 'x' }) // out of time
      fireEvent.keyDown(window, { key: 'x' }) // no bonus
      fireEvent.keyDown(window, { key: ' ' }) // next question
    }
    startRound() // Sequences is introduced before it is played

    fireEvent.keyDown(window, { key: '1' })
    fireEvent.keyDown(window, { key: ' ' }) // reveal the first clue

    // While the clues are coming out the plate rides the newest one.
    expect(cellOf(player.getByRole('progressbar')).textContent).not.toMatch(/^\?/)

    fireEvent.keyDown(window, { key: 'x' }) // passed to the other team

    // The bonus is a naming job, so the plate sits over the "?" instead.
    const bar = player.getByRole('progressbar')
    expect(bar.textContent).toMatch(/1 point/i)
    expect(cellOf(bar).textContent).toMatch(/\?$/)
  })

  it('puts every clue and the answer in front of the host from the start', () => {
    renderMatch()
    click(/start the match/i)
    startRound()
    click(/two reeds/i)

    // Not a card has been turned over for the room, and the host already has
    // the lot - which is the whole point of the second screen.
    expect(player.queryByText('Vesta')).toBeNull()
    for (const clue of ['Ceres', 'Pallas', 'Juno', 'Vesta']) {
      expect(host.getByText(clue)).toBeDefined()
    }
    expect(host.getByText('The first four asteroids to be discovered')).toBeDefined()
  })

  it('keeps the host notes off the screen the room is looking at', () => {
    const puzzle = game.rounds.connections.find((p) => p.glyph === 'two-reeds')!
    expect(puzzle.notes).toBeTruthy()

    renderMatch()
    click(/start the match/i)
    startRound()
    click(/two reeds/i)
    click(/reveal first clue/i)
    click(/buzz \(\+5\)/i)
    click(/correct \(\+5\)/i)

    // The answer is up in the room; the crib that goes with it is not, and
    // never was - not while the clues were coming out either.
    expect(player.getByText(puzzle.answer)).toBeDefined()
    expect(player.queryByText(puzzle.notes!)).toBeNull()
    expect(host.getByText(puzzle.notes!)).toBeDefined()
  })

  it('keeps the keyboard shortcuts working', () => {
    renderMatch()
    click(/start the match/i)
    startRound()

    // 1 picks the first hieroglyph, Space reveals.
    fireEvent.keyDown(window, { key: '1' })
    fireEvent.keyDown(window, { key: ' ' })
    expect(player.getByText('Ceres')).toBeDefined()

    // B buzzes, then C marks it correct.
    fireEvent.keyDown(window, { key: 'b' })
    fireEvent.keyDown(window, { key: 'c' })
    expect(player.getByText('The first four asteroids to be discovered')).toBeDefined()
  })
})

/**
 * The card that introduces a round. It is the one screen where both windows
 * are meant to be showing the same words: the host is reading the rules out,
 * and the room is reading them along.
 */
describe('the card in front of a round', () => {
  it('names the round and puts its rules up on both screens', () => {
    renderMatch()
    click(/start the match/i)

    expect(player.getByRole('heading', { name: 'Connections' })).toBeDefined()
    expect(player.getByText(roundIntro('connections'))).toBeDefined()
    expect(host.getByText(roundIntro('connections'))).toBeDefined()
    // Nothing of the round is behind it yet - not even the picker.
    expect(player.queryByText(/choose a hieroglyph/i)).toBeNull()
  })

  it('opens the round on one press, taking its own rules down with it', () => {
    renderMatch()
    click(/start the match/i)
    click(/start connections$/i)

    expect(player.getByText(/choose a hieroglyph/i)).toBeDefined()
    expect(player.queryByText(roundIntro('connections'))).toBeNull()
  })

  it('is silent, and has no clock on it to name a track by', () => {
    renderMatch()
    click(/start the match/i)
    expect(audioSince()).toEqual([])
    expect(player.queryByRole('progressbar')).toBeNull()
  })

  it('is not what the test-mode jumper lands on - that skips the running order', () => {
    renderMatch()
    fireEvent.click(host.getByLabelText(/test mode/i))
    click(/missing vowels/i)

    expect(player.getByText('Board games')).toBeDefined()
    expect(player.queryByText(roundIntro('missingVowels'))).toBeNull()
  })
})

describe('the points plate fill', () => {
  const TOTAL = 40

  it('is empty as the question opens and full as the clock reads zero', () => {
    expect(timerFillFraction(TOTAL, TOTAL, false)).toBe(0)
    expect(timerFillFraction(0, TOTAL, false)).toBe(1)
  })

  /*
   * The transition is what animates the bar, and it only runs once the width
   * changes - so a running clock has to aim at the end of the second now under
   * way. Aiming at the start of it is what left the bar a second behind.
   */
  it('aims a second ahead while the clock is running', () => {
    expect(timerFillFraction(TOTAL, TOTAL, true)).toBe(1 / TOTAL)
    expect(timerFillFraction(30, TOTAL, true)).toBe(11 / TOTAL)
  })

  it('lands on full for the last second, not after it', () => {
    expect(timerFillFraction(1, TOTAL, true)).toBe(1)
    expect(timerFillFraction(0, TOTAL, true)).toBe(1)
  })

  it('holds the honest position when the clock is not moving', () => {
    expect(timerFillFraction(30, TOTAL, false)).toBe(10 / TOTAL)
  })

  it('never leaves the plate, whatever it is handed', () => {
    expect(timerFillFraction(-5, TOTAL, true)).toBe(1)
    expect(timerFillFraction(99, TOTAL, true)).toBe(1 / TOTAL)
    expect(timerFillFraction(10, 0, true)).toBe(0)
  })
})

describe('the connecting wall', () => {
  /** Fast-forwards past rounds 1 and 2 by playing every question out. */
  function reachWall() {
    renderMatch()
    click(/start the match/i)
    startRound()
    for (let round = 0; round < 2; round++) {
      for (let question = 0; question < 6; question++) {
        fireEvent.keyDown(window, { key: String(question + 1) })
        fireEvent.keyDown(window, { key: ' ' }) // reveal
        fireEvent.keyDown(window, { key: 'x' }) // wrong
        fireEvent.keyDown(window, { key: 'x' }) // no bonus
        fireEvent.keyDown(window, { key: ' ' }) // next question
      }
      // The last question of a round hands on to the next round's card:
      // Sequences after Connections, then the wall's.
      startRound()
    }
  }

  /** Reaches the wall, takes the Lion and puts its sixteen tiles up. */
  function skipToWall() {
    reachWall()
    fireEvent.keyDown(window, { key: '1' })
    fireEvent.keyDown(window, { key: ' ' }) // reveal the wall
  }

  it('holds on the two walls until the team picks one', () => {
    reachWall()
    expect(player.getByText(/choose your wall/i)).toBeDefined()
    expect(player.queryByText('Revolver')).toBeNull()

    // Two walls on offer, not the six hieroglyphs of rounds 1 and 2.
    expect(host.getAllByRole('button', { name: /^(Lion|Water)$/ })).toHaveLength(2)

    fireEvent.click(host.getByRole('button', { name: 'Lion' }))
    // Picked, but not up: the board waits for the host like a clue card does.
    expect(player.queryByText('Revolver')).toBeNull()

    fireEvent.keyDown(window, { key: ' ' })
    expect(player.getByText('Revolver')).toBeDefined()
  })

  it('leaves the second team only the wall the first did not take', () => {
    reachWall()
    fireEvent.click(host.getByRole('button', { name: 'Water' }))
    fireEvent.keyDown(window, { key: ' ' }) // reveal the wall
    // Solve it outright, name all four, then hand over.
    for (const group of WALL_GROUPS[1]!) {
      for (const clue of group) {
        fireEvent.click(tile(clue))
      }
    }
    nameAllConnections()
    fireEvent.keyDown(window, { key: ' ' })

    expect(host.getByRole('button', { name: 'Lion' }).hasAttribute('disabled')).toBe(false)
    expect(host.getByRole('button', { name: 'Water' }).hasAttribute('disabled')).toBe(true)
  })

  it('lays out sixteen tiles and locks a correct group', () => {
    skipToWall()
    expect(player.getByText('Revolver')).toBeDefined()

    // A real group from the sample game's first wall.
    for (const clue of ['Revolver', 'Help!', 'Let It Be', 'Rubber Soul']) {
      fireEvent.click(tile(clue))
    }

    // Locked tiles are no longer buttons.
    expect(host.queryByRole('button', { name: 'Revolver' })).toBeNull()
    expect(player.getByText('Revolver')).toBeDefined()
  })

  it('shakes the four tiles that were offered and none of the rest', () => {
    skipToWall()

    // One from each of three groups: wrong, and free - the lives only start
    // once two groups are resolved.
    const offered = ['Revolver', 'Navy', 'Bowline', 'Help!']
    for (const clue of offered) fireEvent.click(tile(clue))

    for (const clue of offered) {
      expect(projectedTile(clue).hasAttribute('data-shake')).toBe(true)
    }
    // The rest of the wall is still perfectly good and looks it. 'Help!' is in
    // the offer, so the group it came from is the case that matters: three of
    // its four are untouched.
    for (const clue of ['Let It Be', 'Rubber Soul', 'Cobalt', 'Reef', 'Windsor']) {
      expect(projectedTile(clue).hasAttribute('data-shake')).toBe(false)
    }
  })

  it('reaches the naming stage and scores a perfect wall as 10', () => {
    skipToWall()
    for (const group of WALL_GROUPS[0]!) {
      for (const clue of group) {
        fireEvent.click(tile(clue))
      }
    }

    expect(player.getByText(/connection 1 of 4/i)).toBeDefined()
    nameAllConnections()

    expect(player.getByText(/10 points to Team A/i)).toBeDefined()
    expect(player.getByText(/perfect wall/i)).toBeDefined()
  })

  it('keeps every connection back until the host shows it, one at a time', () => {
    skipToWall()
    for (const group of WALL_GROUPS[0]!) {
      for (const clue of group) {
        fireEvent.click(tile(clue))
      }
    }

    // The wall is solved, so nothing is left to work out - and nothing is up.
    expect(player.getByText(/connection 1 of 4/i)).toBeDefined()
    for (const connection of WALL_CONNECTIONS) {
      expect(player.queryByText(connection)).toBeNull()
    }
    // No verdict to give until there is something on the board.
    expect(host.queryByRole('button', { name: /connection correct/i })).toBeNull()

    fireEvent.keyDown(window, { key: ' ' })
    expect(player.getAllByText(WALL_CONNECTIONS[0]!).length).toBeGreaterThan(0)
    expect(player.queryByText(WALL_CONNECTIONS[1]!)).toBeNull()

    click(/connection correct/i)
    expect(player.getByText(/connection 2 of 4/i)).toBeDefined()
    expect(player.queryByText(WALL_CONNECTIONS[1]!)).toBeNull()
  })

  it('gives the host a note per connection, and shows the room none of them', () => {
    skipToWall()
    const notes = game.rounds.walls[0]!.groups.flatMap((group) => group.notes ?? [])
    expect(notes.length).toBeGreaterThan(0)

    // Open from the first tile, beside the connection they belong to.
    for (const note of notes) {
      expect(host.getByText(note)).toBeDefined()
      expect(player.queryByText(note)).toBeNull()
    }

    // Still nowhere near the room once the connections are being asked for.
    for (const group of WALL_GROUPS[0]!) {
      for (const clue of group) fireEvent.click(tile(clue))
    }
    fireEvent.keyDown(window, { key: ' ' }) // show the first connection
    expect(player.getAllByText(WALL_CONNECTIONS[0]!).length).toBeGreaterThan(0)
    for (const note of notes) {
      expect(player.queryByText(note)).toBeNull()
    }
  })

  it('offers the solved wall, then the connections, when the lives go', () => {
    skipToWall()

    // Two groups resolved, then three wrong attempts: the lives are spent.
    for (const group of WALL_GROUPS[0]!.slice(0, 2)) {
      for (const clue of group) fireEvent.click(tile(clue))
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      for (const clue of ['Bowline', 'Reef', 'Windsor', 'Baltic']) {
        fireEvent.click(tile(clue))
      }
    }

    // The wall has stopped, but nothing has moved on: the eight tiles the team
    // never grouped are still where they left them, and nothing is named.
    expect(player.queryByText(/connection 1 of 4/i)).toBeNull()
    expect(tile('Bowline')).toBeDefined()

    click(/show the solved wall/i)
    // Every tile is in its group now, so none of them is a button any more.
    expect(host.queryByRole('button', { name: 'Bowline' })).toBeNull()
    expect(player.getByText('Bowline')).toBeDefined()
    // The wall came out; its connections did not.
    for (const connection of WALL_CONNECTIONS) {
      expect(player.queryByText(connection)).toBeNull()
    }

    click(/ask for the connections/i)
    expect(player.getByText(/connection 1 of 4/i)).toBeDefined()
  })
})

/** The four connections of the sample game's first wall, in group order. */
const WALL_CONNECTIONS = ['Beatles albums', 'Shades of blue', 'Types of knot', '___ Sea']

/** Shows each of the four connections in turn and marks it right. */
function nameAllConnections() {
  for (let i = 0; i < 4; i++) {
    fireEvent.keyDown(window, { key: ' ' }) // show it
    click(/connection correct/i)
  }
}

/** The first three groups of each wall in the sample game. */
const WALL_GROUPS = [
  [
    ['Revolver', 'Help!', 'Let It Be', 'Rubber Soul'],
    ['Navy', 'Cobalt', 'Teal', 'Azure'],
    ['Bowline', 'Reef', 'Windsor', 'Clove hitch'],
  ],
  [
    ['Sigma', 'Omega', 'Kappa', 'Lambda'],
    ['Sicilian', 'Caro-Kann', 'Ruy Lopez', 'English'],
    ['Skyfall', 'Goldfinger', 'Thunderball', 'Moonraker'],
  ],
]

describe('missing vowels', () => {
  it('shows a stripped clue and scores a buzz', () => {
    renderMatch()
    click(/start the match/i)
    startRound()

    // Play out both clue-set rounds, failing every question.
    for (let round = 0; round < 2; round++) {
      for (let question = 0; question < 6; question++) {
        fireEvent.keyDown(window, { key: String(question + 1) })
        fireEvent.keyDown(window, { key: ' ' }) // reveal
        fireEvent.keyDown(window, { key: 'x' }) // wrong
        fireEvent.keyDown(window, { key: 'x' }) // no bonus
        fireEvent.keyDown(window, { key: ' ' }) // next question
      }
      startRound() // onto Sequences, then onto the wall
    }

    // Solve both walls: three groups resolves the fourth and ends the stage.
    for (const [index, groups] of WALL_GROUPS.entries()) {
      // Team A takes the Lion, so Team B is left with the Water.
      fireEvent.keyDown(window, { key: String(index + 1) })
      fireEvent.keyDown(window, { key: ' ' }) // reveal the wall
      for (const group of groups) {
        for (const clue of group) {
          fireEvent.click(tile(clue))
        }
      }
      nameAllConnections()
      fireEvent.keyDown(window, { key: ' ' }) // on to the next wall / round
    }
    startRound() // and past the last card of the four

    // The first category card.
    expect(player.getByText('Board games')).toBeDefined()
    fireEvent.keyDown(window, { key: ' ' })

    // The clue is on the board as the engine derives it - vowels gone.
    const firstItem = game.rounds.missingVowels[0]!.items[0]
    expect(firstItem.answer).toBe('SNAKES AND LADDERS')
    expect(player.getByText(missingVowelsDisplay(firstItem, game.language))).toBeDefined()

    // Team B buzzes and gets it.
    fireEvent.keyDown(window, { key: 'l' })
    expect(player.getByText(/Team B buzzed in/i)).toBeDefined()
    fireEvent.keyDown(window, { key: 'c' })

    // 10 for their perfect wall, plus the point they just won.
    expect(host.getByLabelText('Team B score').textContent).toBe('11')
    expect(host.getByLabelText('Team A score').textContent).toBe('10')
  })

  /*
   * The rest of the round is quicker to reach through test mode, which
   * unlocks the round without changing a single rule inside it.
   */
  function openVowels() {
    renderMatch()
    fireEvent.click(host.getByLabelText(/test mode/i))
    click(/missing vowels/i)
  }

  it('counts nothing on screen, and hangs its clock in the header', () => {
    openVowels()
    // The clock is up from the moment the round opens - it runs through the
    // category card, so the card has to show it.
    expect(player.getByText('Board games')).toBeDefined()
    expect(player.getByText(formatClock(MISSING_VOWELS_SECONDS))).toBeDefined()
    expect(player.queryByText(/category\s*\d/i)).toBeNull()

    fireEvent.keyDown(window, { key: ' ' })
    expect(player.queryByText(/category\s*\d/i)).toBeNull()
    // No "3 of 16" either: nothing on this board is numbered.
    expect(player.queryByText(/\d+\s+of\s+\d+/i)).toBeNull()
  })

  it('hands a missed clue straight to the other team, with no second buzz', () => {
    openVowels()
    fireEvent.keyDown(window, { key: ' ' }) // start the category
    fireEvent.keyDown(window, { key: 'a' }) // Team A buzzes
    fireEvent.keyDown(window, { key: 'x' }) // and misses

    expect(player.getByText(/over to team b/i)).toBeDefined()
    fireEvent.keyDown(window, { key: 'c' }) // Team B answers on the spot
    expect(host.getByLabelText('Team A score').textContent).toBe('-1')
    expect(host.getByLabelText('Team B score').textContent).toBe('1')
  })

  it('times the live clue on the host screen only', () => {
    openVowels()
    // No clue is up on the category card, so there is nothing to time.
    expect(host.queryByLabelText(/time on this clue/i)).toBeNull()

    fireEvent.keyDown(window, { key: ' ' }) // start the category
    expect(host.getByLabelText(/time on this clue/i).textContent).toBe(formatClock(0))
    expect(player.queryByLabelText(/time on this clue/i)).toBeNull()
  })

  it('turns the clue timer red once a clue has stalled', () => {
    vi.useFakeTimers()
    try {
      openVowels()
      fireEvent.keyDown(window, { key: ' ' }) // start the category
      const timer = () => host.getByLabelText(/time on this clue/i)

      act(() => {
        vi.advanceTimersByTime((MISSING_VOWELS_CLUE_WARN_SECONDS - 1) * 1000)
      })
      expect(timer().hasAttribute('data-stale')).toBe(false)

      // Ticks ride animation frames, so give the last second a frame to land.
      // The exact count is the engine's business and tested there.
      act(() => {
        vi.advanceTimersByTime(1100)
      })
      expect(timer().textContent).toBe(formatClock(MISSING_VOWELS_CLUE_WARN_SECONDS))
      expect(timer().hasAttribute('data-stale')).toBe(true)

      // The next clue starts clean.
      fireEvent.keyDown(window, { key: ' ' }) // nobody has it: answer up
      fireEvent.keyDown(window, { key: ' ' }) // next clue
      expect(timer().hasAttribute('data-stale')).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows the answer before moving on from a skipped clue', () => {
    openVowels()
    fireEvent.keyDown(window, { key: ' ' }) // start the category
    const items = game.rounds.missingVowels[0]!.items

    fireEvent.keyDown(window, { key: ' ' }) // nobody has it
    expect(player.getByText(items[0]!.answer)).toBeDefined()
    // The answer replaces the clue rather than sitting above it: the room has
    // been reading that string all question and the answer is what it is for.
    // The host keeps both, because the host is reading it out.
    expect(player.queryByText(missingVowelsDisplay(items[0]!, game.language))).toBeNull()
    expect(host.getByText(missingVowelsDisplay(items[0]!, game.language))).toBeDefined()

    fireEvent.keyDown(window, { key: ' ' }) // and on to the next one
    expect(player.getByText(missingVowelsDisplay(items[1]!, game.language))).toBeDefined()
  })
})

describe('sudden death', () => {
  const tiebreak = game.rounds.tiebreak!

  /**
   * Opens round 4 and skips every clue in it, which leaves the match at 0-0 -
   * and a level match does not end. The last press is the one that would
   * normally put the final scores up.
   */
  function playToATie() {
    renderMatch()
    fireEvent.click(host.getByLabelText(/test mode/i))
    click(/missing vowels/i)

    for (const group of game.rounds.missingVowels) {
      fireEvent.keyDown(window, { key: ' ' }) // start the category
      for (const _ of group.items) {
        fireEvent.keyDown(window, { key: ' ' }) // nobody has it
        fireEvent.keyDown(window, { key: ' ' }) // and on
      }
    }

    expect(host.getByLabelText('Team A score').textContent).toBe('0')
    expect(host.getByLabelText('Team B score').textContent).toBe('0')
    fireEvent.keyDown(window, { key: ' ' })
  }

  it('plays a spare clue rather than ending level, and never shows its answer', () => {
    playToATie()

    // Its own category, on both screens - and the answer on the host's alone.
    // Straight onto it, too: sudden death gets no rules card, because to the
    // room it is round 4 carrying on rather than a round of its own.
    expect(player.getByText(tiebreak.category)).toBeDefined()
    expect(host.getAllByText(/sudden death/i).length).toBeGreaterThan(0)
    expect(player.queryByText(tiebreak.item.answer)).toBeNull()
    expect(host.getByText(tiebreak.item.answer)).toBeDefined()

    // The clue goes up stripped, and stays stripped: revealing it would hand
    // the match to whoever reads fastest.
    fireEvent.keyDown(window, { key: ' ' })
    expect(player.getByText(missingVowelsDisplay(tiebreak.item, game.language))).toBeDefined()
    expect(player.queryByText(tiebreak.item.answer)).toBeNull()
  })

  it('settles the match on the buzzing team taking it', () => {
    playToATie()
    fireEvent.keyDown(window, { key: ' ' }) // put the clue up

    fireEvent.keyDown(window, { key: 'a' })
    expect(player.getByText(/team a buzzed in/i)).toBeDefined()
    fireEvent.keyDown(window, { key: 'c' })

    expect(host.getByLabelText('Team A score').textContent).toBe('1')
    // Over, so the answer can go up at last - and it goes up the way round 4's
    // answers do: in place of the clue, which leaves the board with it alone.
    expect(player.getByText(tiebreak.item.answer)).toBeDefined()
    expect(player.queryByText(missingVowelsDisplay(tiebreak.item, game.language))).toBeNull()
    expect(player.getByText(/team a win/i)).toBeDefined()

    fireEvent.keyDown(window, { key: ' ' })
    expect(player.getByText(/team a win/i)).toBeDefined()
    expect(player.queryByText(/a tie/i)).toBeNull()
  })

  it('settles it just as firmly on a miss - the other team takes the match', () => {
    playToATie()
    fireEvent.keyDown(window, { key: ' ' }) // put the clue up

    fireEvent.keyDown(window, { key: 'a' })
    fireEvent.keyDown(window, { key: 'x' })

    // The penalty is the mechanism: Team A go a point down, so Team B are a
    // point clear and the match is theirs without answering.
    expect(host.getByLabelText('Team A score').textContent).toBe('-1')
    expect(host.getByLabelText('Team B score').textContent).toBe('0')
    expect(player.getByText(/team b win/i)).toBeDefined()
    // No pass, so there is no second verdict to give - only the way out.
    expect(host.queryByRole('button', { name: /correct/i })).toBeNull()

    fireEvent.keyDown(window, { key: ' ' })
    expect(player.getByText(/team b win/i)).toBeDefined()
  })

  it('has no clock in the header for a round that cannot run out', () => {
    playToATie()
    fireEvent.keyDown(window, { key: ' ' })
    expect(player.queryByRole('progressbar')).toBeNull()
    expect(player.queryByText(formatClock(MISSING_VOWELS_SECONDS))).toBeNull()
  })

  it('plays its own track under the clue and cues the buzz over it', () => {
    playToATie()
    audioSince()

    // Not a music<seconds> track: this is the one round with no clock to name
    // one by, so it has a track of its own.
    fireEvent.keyDown(window, { key: ' ' })
    expect(audioSince()).toEqual(['play tiebreak.mp3', 'play vowels-clue.mp3'])

    // The buzz does not disturb the track under it - the clue is still live.
    fireEvent.keyDown(window, { key: 'a' })
    expect(audioSince()).toEqual(['play vowels-buzzer.mp3'])
  })

  it('stops the track and sounds the end on the verdict, either way', () => {
    for (const verdict of ['c', 'x']) {
      cleanup()
      playToATie()
      fireEvent.keyDown(window, { key: ' ' })
      fireEvent.keyDown(window, { key: 'a' })
      audioSince()

      fireEvent.keyDown(window, { key: verdict })
      expect(audioSince(), `after ${verdict}`).toEqual([
        'pause tiebreak.mp3',
        'play tiebreak-end.mp3',
      ])
    }
  })
})

describe('test mode', () => {
  /** Turns the switch on at setup and opens a round from the panel. */
  function launch(round: RegExp) {
    renderMatch()
    fireEvent.click(host.getByLabelText(/test mode/i))
    click(round)
  }

  it('opens the wall without playing rounds 1 and 2', () => {
    launch(/connecting wall/i)
    click(/^Lion$/)
    click(/reveal the wall/i)
    expect(player.getByText('Revolver')).toBeDefined()
    expect(host.getByLabelText('Team A score').textContent).toBe('0')
  })

  it('opens Missing Vowels without playing the wall', () => {
    launch(/missing vowels/i)
    expect(player.getByText('Board games')).toBeDefined()
  })

  it('gives the room the same wall it would see on the night', () => {
    launch(/connecting wall/i)
    click(/^Lion$/)
    click(/reveal the wall/i)

    // Test mode reaches the host screen and stops there. A rehearsal has to
    // look to the room exactly like the real thing, and the host already has
    // every connection whether the switch is on or off.
    for (const connection of WALL_CONNECTIONS) {
      expect(player.queryByText(connection)).toBeNull()
      expect(host.getAllByText(connection)).toHaveLength(1)
    }
  })

  it('changes no rule: a wrong four still fails to lock', () => {
    launch(/connecting wall/i)
    click(/^Lion$/)
    click(/reveal the wall/i)
    for (const clue of ['Revolver', 'Navy', 'Bowline', 'Baltic']) {
      fireEvent.click(tile(clue))
    }
    // All four are still loose, so all four are still buttons.
    expect(tile('Revolver')).toBeDefined()
  })

  it('jumps between rounds mid-match, and the bar can be switched off', () => {
    launch(/connecting wall/i)
    click(/^Sequences$/)
    expect(player.getByText(/choose a hieroglyph/i)).toBeDefined()

    click(/leave test mode/i)
    expect(host.queryByRole('button', { name: /^Sequences$/ })).toBeNull()
  })
})

/*
 * A picture or a piece of music is a question the room answers by recognising
 * it, and a room that did not recognise it never finds out what it was: the
 * board's answer plate names the *connection*, not the four things connected.
 * The caption is that missing line, and when it may be read is the whole of it.
 */
describe('naming a picture or a track', () => {
  /** Opens the music question and takes it to the answer. */
  function playMusicQuestionOut() {
    renderMatch({ game: musicGame() })
    click(/start the match/i)
    startRound()
    click(/two reeds/i)
    click(/reveal first clue/i)
  }

  it('keeps a caption off the board until the answer is up', () => {
    playMusicQuestionOut()

    // The clue is playing. What it is, is the question.
    expect(player.queryByText('Track 1')).toBeNull()

    click(/buzz \(\+5\)/i)
    expect(player.queryByText('Track 1')).toBeNull()

    // The whole board is up for the opposition's bonus - still no names.
    click(/wrong$/i)
    expect(player.queryByText('Track 1')).toBeNull()
    expect(player.queryByText('Track 4')).toBeNull()

    click(/no bonus/i)
    for (const track of ['Track 1', 'Track 2', 'Track 3', 'Track 4']) {
      expect(player.getByText(track)).toBeDefined()
    }
  })

  /*
   * The host is reading clues they cannot hear, so the caption is on that
   * screen from the moment the question opens - the same trade as the notes
   * and the answer, which sit there the whole time too.
   */
  it('gives the host every caption from the start', () => {
    renderMatch({ game: musicGame() })
    click(/start the match/i)
    startRound()
    click(/two reeds/i)

    expect(host.getByText('[audio] Track 1')).toBeDefined()
    expect(host.getByText('[audio] Track 4')).toBeDefined()
  })
})

describe('the sound test', () => {
  const track = `music${CLUE_SET_SECONDS}.mp3`

  it('plays in the room until the host stops it', () => {
    renderMatch()
    click(/play a test sound/i)
    expect(audioSince()).toEqual([`play ${track}`])

    click(/stop the test sound/i)
    expect(audioSince()).toEqual([`pause ${track}`])
    expect(host.getByRole('button', { name: /play a test sound/i })).toBeDefined()
  })

  it('is not offered without a player screen to play it', () => {
    const bus = channelBus()
    const view = render(<Host game={game} onExit={() => {}} makeChannel={bus.make} />)
    expect(within(view.container).queryByRole('button', { name: /test sound/i })).toBeNull()
  })

  it('waits for the splash, which is what unlocks the audio', () => {
    renderMatch({ skipStart: true })
    click(/play a test sound/i)
    expect(audioSince()).toEqual([])

    fireEvent.click(player.getByRole('button', { name: /^start$/i }))
    expect(audioSince()).toEqual([`play ${track}`])
  })

  it('stops when the match starts', () => {
    renderMatch()
    click(/play a test sound/i)
    audioSince()
    click(/start the match/i)
    expect(audioSince()).toEqual([`pause ${track}`])
  })

  it('is over once the player screen closes, so a new one opens silent', () => {
    const bus = channelBus()
    const view = render(<Host game={game} onExit={() => {}} makeChannel={bus.make} />)
    host = within(view.container)
    const first = render(<PlayerScreen session={null} makeChannel={bus.make} />)
    fireEvent.click(within(first.container).getByRole('button', { name: /^start$/i }))
    click(/play a test sound/i)
    act(() => first.unmount())
    audioSince()

    const second = render(<PlayerScreen session={null} makeChannel={bus.make} />)
    fireEvent.click(within(second.container).getByRole('button', { name: /^start$/i }))
    expect(audioSince()).toEqual([])
    expect(host.getByRole('button', { name: /play a test sound/i })).toBeDefined()
  })
})

describe('sound', () => {
  /**
   * The music is picked by the clock rather than by the round, and rounds 1
   * and 2 hand it to the question: it starts on the first clue and is left to
   * finish on its own, so the clock running out does not cut it off.
   */
  it('starts the question music on the first clue and cues each one after it', () => {
    renderMatch()
    click(/start the match/i)
    startRound()
    click(/two reeds/i)
    // The picker is silent - nothing has a clock yet.
    expect(audioSince()).toEqual([])

    click(/reveal first clue/i)
    expect(audioSince()).toEqual([`play music${CLUE_SET_SECONDS}.mp3`, 'play clue.mp3'])

    // A second clue is cued, and does not disturb the music under it.
    click(/next clue/i)
    expect(audioSince()).toEqual(['play clue.mp3'])
  })

  it('holds the clock and the music on a pause, and picks both up again', () => {
    vi.useFakeTimers()
    try {
      renderMatch()
      click(/start the match/i)
      startRound()
      click(/two reeds/i)
      // Nothing is counting yet, so there is nothing to pause.
      const pause = () => host.getByRole('button', { name: /pause$/i }) as HTMLButtonElement
      expect(pause().disabled).toBe(true)

      click(/reveal first clue/i)
      audioSince()
      click(/pause$/i)
      expect(audioSince()).toEqual([`pause music${CLUE_SET_SECONDS}.mp3`])
      expect(player.getByText('paused')).toBeDefined()
      const next = host.getByRole('button', { name: /next clue/i }) as HTMLButtonElement
      expect(next.disabled).toBe(true)

      act(() => {
        vi.advanceTimersByTime(5000)
      })
      expect(player.getByText(formatClock(CLUE_SET_SECONDS))).toBeDefined()

      // T is the same button.
      fireEvent.keyDown(window, { key: 't' })
      expect(audioSince()).toEqual([`play music${CLUE_SET_SECONDS}.mp3`])
      act(() => {
        vi.advanceTimersByTime(2100)
      })
      expect(player.getByText(formatClock(CLUE_SET_SECONDS - 2))).toBeDefined()
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not replay a track that had already ended when the match was paused', () => {
    const ended = vi.spyOn(window.HTMLMediaElement.prototype, 'ended', 'get').mockReturnValue(true)
    try {
      renderMatch({ game: musicGame() })
      click(/start the match/i)
      startRound()
      click(/two reeds/i)
      click(/reveal first clue/i)
      click(/pause$/i)
      audioSince()
      click(/resume$/i)
      expect(audioSince()).toEqual([])
    } finally {
      ended.mockRestore()
    }
  })

  it('cuts the music on a buzz, and marks the board filling up', () => {
    renderMatch()
    click(/start the match/i)
    startRound()
    click(/two reeds/i)
    click(/reveal first clue/i)
    audioSince()

    click(/buzz \(\+5\)/i)
    expect(audioSince()).toEqual([`pause music${CLUE_SET_SECONDS}.mp3`, 'play buzzer.mp3'])

    // Right answer: the rest of the board goes up with the answer.
    click(/correct \(\+5\)/i)
    expect(audioSince()).toEqual(['play clues-complete.mp3'])
  })

  it('marks the board filling up for the opposition too, and only once', () => {
    renderMatch()
    click(/start the match/i)
    startRound()
    click(/two reeds/i)
    click(/reveal first clue/i)
    audioSince()

    click(/out of time/i)
    expect(audioSince()).toEqual([
      `pause music${CLUE_SET_SECONDS}.mp3`,
      'play clues-complete.mp3',
    ])

    // The bonus resolving shows nothing new, so it says nothing.
    click(/no bonus/i)
    expect(audioSince()).toEqual([])
  })

  /*
   * A question whose clues are music. Nothing plays under it - the clue is the
   * thing to listen to - and the clue itself starts when the clue lands, so
   * the room hears a reveal rather than the host reaching for a player.
   */
  function openMusicQuestion() {
    renderMatch({ game: musicGame() })
    click(/start the match/i)
    startRound()
    click(/two reeds/i)
    audioSince()
  }

  /*
   * The pick is the moment to say it. By the time the first clue is playing,
   * the room is already listening to the thing it should have been warned
   * about - and a picker is silent on every other question, so the cue lands
   * in a gap rather than over anything.
   */
  it('says a question is music as it opens, and only then', () => {
    renderMatch({ game: musicGame() })
    click(/start the match/i)
    startRound()

    click(/two reeds/i)
    expect(audioSince()).toEqual(['play music-question.mp3'])

    // Not again on the clues that follow - it is a heads-up, not a cue.
    click(/reveal first clue/i)
    expect(audioSince()).toEqual(['play track-1', 'play clue.mp3'])
  })

  it('says nothing extra when the question is made of words', () => {
    renderMatch()
    click(/start the match/i)
    startRound()

    click(/two reeds/i)
    expect(audioSince()).toEqual([])
  })

  it('plays the clue itself, with no bed under it', () => {
    openMusicQuestion()

    click(/reveal first clue/i)
    // No music45.mp3: the question's own clue is what the room is listening to.
    expect(audioSince()).toEqual(['play track-1', 'play clue.mp3'])
  })

  it('cuts the clue playing when the next one lands', () => {
    openMusicQuestion()
    click(/reveal first clue/i)
    audioSince()

    click(/next clue/i)
    expect(audioSince()).toEqual(['pause track-1', 'play track-2', 'play clue.mp3'])
  })

  it('cuts the clue on a buzz', () => {
    openMusicQuestion()
    click(/reveal first clue/i)
    audioSince()

    click(/buzz \(\+5\)/i)
    expect(audioSince()).toEqual(['pause track-1', 'play buzzer.mp3'])
  })

  /*
   * Nothing stops a track while the question is running. A reveal cuts the
   * clue before it and a buzz cuts the lot, and those are the host's moves
   * anyway - a bar button that killed the music mid-phrase would only ever
   * sound like a mistake in the room.
   */
  it('gives the host no way to cut a clue short while the question runs', () => {
    openMusicQuestion()
    click(/reveal first clue/i)

    expect(host.queryByRole('button', { name: /stop/i })).toBeNull()
    expect(host.queryByRole('button', { name: /play clue/i })).toBeNull()

    // Nor on the pass, where the host is walking the opposition through them.
    click(/out of time \/ pass/i)
    click(/play clue 2/i)
    expect(host.queryByRole('button', { name: /stop/i })).toBeNull()
  })

  /*
   * The pass. Everything is on the board by then and there is nothing left to
   * reveal, so the opposition would be deciding on clues nobody ever heard.
   * The host plays those instead, one press each - starting after the clue the
   * active team reached, because the opposition was in the room for that one.
   */
  it('plays the opposition the clues it has not heard, one press each', () => {
    openMusicQuestion()
    click(/reveal first clue/i)
    click(/out of time \/ pass/i)
    audioSince()

    // One clue was played before the pass, so the replay opens on the second.
    click(/play clue 2/i)
    expect(audioSince()).toEqual(['play track-2'])

    // The next press cuts it and carries on rather than starting over.
    click(/play clue 3/i)
    expect(audioSince()).toEqual(['pause track-2', 'play track-3'])

    click(/no bonus/i)
    expect(audioSince()).toEqual(['pause track-3'])
  })

  /*
   * The answer. The connection is named and the captions are up, so the four
   * pieces can finally be played as what they were - a button each, in any
   * order the room asks for, however much of the board the teams heard while
   * it was still a question.
   */
  it('gives the host a button per track once the answer is up', () => {
    openMusicQuestion()
    click(/reveal first clue/i)
    click(/buzz \(\+5\)/i)
    click(/correct \(\+5\)/i)
    audioSince()

    click(/play clue 4/i)
    expect(audioSince()).toEqual(['play track-4'])

    // Back to the first, which the pass would never have offered again.
    click(/play clue 1/i)
    expect(audioSince()).toEqual(['pause track-4', 'play track-1'])

    // The same button again plays it again, rather than doing nothing.
    click(/play clue 1/i)
    expect(audioSince()).toEqual(['pause track-1', 'play track-1'])

    // Moving on cuts whatever is still running.
    click(/next question/i)
    expect(audioSince()).toEqual(['pause track-1'])
  })

  /*
   * And the one stop in the game, which is here because the host is playing
   * the board back to a room that already knows the answer - so how much of
   * each track it hears is theirs to call. It waits on the bar, greyed, until
   * something is actually sounding.
   */
  it('lets the host cut a track short once the answer is up', () => {
    openMusicQuestion()
    click(/reveal first clue/i)
    click(/buzz \(\+5\)/i)
    click(/correct \(\+5\)/i)
    audioSince()

    expect(host.getByRole('button', { name: /stop the music/i })).toHaveProperty(
      'disabled',
      true,
    )

    click(/play clue 3/i)
    expect(audioSince()).toEqual(['play track-3'])
    click(/stop the music/i)
    expect(audioSince()).toEqual(['pause track-3'])

    // ...and the board is silent, not paused part-way: a press plays again.
    click(/play clue 3/i)
    expect(audioSince()).toEqual(['play track-3'])
  })

  /*
   * Sequences' fourth is the card the team had to name, so it is the one piece
   * of music the room never hears while the question is live - not even on the
   * pass, where the opposition is still being asked for it.
   */
  it("plays Sequences' fourth only once the answer is up", () => {
    renderMatch({ game: musicGame() })
    fireEvent.click(host.getByLabelText(/test mode/i))
    click(/^Sequences$/)
    click(/two reeds/i)
    click(/reveal first clue/i)
    click(/out of time \/ pass/i)

    // The pass offers the clues it has not heard, and nothing beyond them.
    expect(host.getByRole('button', { name: /play clue 2/i })).toBeDefined()
    expect(host.queryByRole('button', { name: /play the fourth/i })).toBeNull()

    click(/no bonus/i)
    audioSince()
    click(/play the fourth/i)
    expect(audioSince()).toEqual(['play seq-4'])
  })

  it('offers no replay when the team already heard the whole board', () => {
    openMusicQuestion()
    for (const label of [/reveal first clue/i, /next clue/i, /next clue/i, /next clue/i]) {
      click(label)
    }
    click(/out of time \/ pass/i)

    expect(host.getByRole('button', { name: /all clues played/i })).toHaveProperty(
      'disabled',
      true,
    )
  })

  it('offers no playback at all on a question made of words', () => {
    renderMatch()
    click(/start the match/i)
    startRound()
    click(/two reeds/i)
    click(/reveal first clue/i)
    click(/out of time \/ pass/i)
    expect(host.queryByRole('button', { name: /play clue/i })).toBeNull()

    // Nor once its answer is up, where a music question grows four of them.
    click(/no bonus/i)
    expect(host.queryByRole('button', { name: /play clue/i })).toBeNull()
    expect(host.queryByRole('button', { name: /stop the music/i })).toBeNull()
  })

  it('shows the room a picture for a music clue, never a player', () => {
    openMusicQuestion()
    click(/reveal first clue/i)

    expect(player.getByAltText(/music clue/i)).toBeDefined()
    // Neither screen carries a player element any more, which is why this one
    // assertion is not scoped: the room must not be given a control, and the
    // host runs the playback from the bar rather than from the board.
    expect(document.querySelector('audio')).toBeNull()
  })

  /** Opens the wall from the test-mode panel and takes the Lion. */
  function openWall() {
    renderMatch()
    fireEvent.click(host.getByLabelText(/test mode/i))
    click(/connecting wall/i)
    click(/^Lion$/)
  }

  it('starts the wall music with the tiles, not with the pick', () => {
    openWall()
    // Picked but not up: no tiles, no clock, no music.
    expect(audioSince()).toEqual([])

    click(/reveal the wall/i)
    expect(audioSince()).toEqual([`play music${WALL_SECONDS}.mp3`])
  })

  it('cues every tile picked, and the four that do not go together', () => {
    openWall()
    click(/reveal the wall/i)
    audioSince()

    // Three Beatles albums and a blue: the fourth tile is checked at once.
    for (const clue of ['Revolver', 'Help!', 'Let It Be', 'Navy']) {
      fireEvent.click(tile(clue))
    }
    expect(audioSince()).toEqual([
      'play wall-select.mp3',
      'play wall-select.mp3',
      'play wall-select.mp3',
      'play wall-select.mp3',
      'play wall-wrong.mp3',
    ])

    // Deselecting is not a pick, so it says nothing.
    fireEvent.click(tile('Revolver'))
    audioSince()
    fireEvent.click(tile('Revolver'))
    expect(audioSince()).toEqual([])
  })

  it('cues a resolved group, and the wall coming out with the music', () => {
    openWall()
    click(/reveal the wall/i)
    audioSince()

    const [beatles, blues, knots] = WALL_GROUPS[0]!
    for (const clue of beatles!) fireEvent.click(tile(clue))
    expect(audioSince()).toEqual([
      'play wall-select.mp3',
      'play wall-select.mp3',
      'play wall-select.mp3',
      'play wall-select.mp3',
      'play wall-correct.mp3',
    ])

    for (const clue of blues!) fireEvent.click(tile(clue))
    audioSince()

    // The third group resolves the fourth, so the wall comes out here - and
    // that, not the clock, is what stops the music.
    for (const clue of knots!) fireEvent.click(tile(clue))
    expect(audioSince()).toEqual([
      'play wall-select.mp3',
      'play wall-select.mp3',
      'play wall-select.mp3',
      `pause music${WALL_SECONDS}.mp3`,
      'play wall-select.mp3',
      'play wall-correct.mp3',
      'play wall-solved.mp3',
    ])
  })

  it('stops the wall music when the match leaves the wall', () => {
    openWall()
    click(/reveal the wall/i)
    audioSince()

    // Rounds stop their own music as they unmount, so nothing plays on into
    // the next one - here the wall is abandoned from the test-mode bar.
    click(/^Missing Vowels$/)
    expect(audioSince()).toEqual([`pause music${WALL_SECONDS}.mp3`])
  })

  it('stops the wall music and sounds the end when the clock runs out', () => {
    vi.useFakeTimers()
    try {
      openWall()
      click(/reveal the wall/i)
      audioSince()

      act(() => {
        vi.advanceTimersByTime((WALL_SECONDS + 2) * 1000)
      })

      const heard = audioSince()
      expect(heard).toContain('play wall-timer-end.mp3')
      // The wall is over however it ended, so the track goes with it.
      expect(heard.filter((entry) => entry.includes('music'))).toEqual([
        `pause music${WALL_SECONDS}.mp3`,
      ])
    } finally {
      vi.useRealTimers()
    }
  })

  it('stops the wall music and sounds the end when the lives go', () => {
    openWall()
    click(/reveal the wall/i)

    // Two groups down, so the next three wrong attempts cost the three lives.
    const [beatles, blues] = WALL_GROUPS[0]!
    for (const clue of beatles!) fireEvent.click(tile(clue))
    for (const clue of blues!) fireEvent.click(tile(clue))
    audioSince()

    for (let attempt = 0; attempt < 3; attempt++) {
      for (const clue of ['Bowline', 'Reef', 'Windsor', 'Baltic']) {
        fireEvent.click(tile(clue))
      }
    }

    const heard = audioSince()
    // The last life ends the wall exactly as the clock does, and says so.
    expect(heard).toContain('play wall-timer-end.mp3')
    expect(heard.filter((entry) => entry.includes('music'))).toEqual([
      `pause music${WALL_SECONDS}.mp3`,
    ])
  })

  /** Opens Missing Vowels from the test-mode panel, on its category card. */
  function openVowels() {
    renderMatch()
    fireEvent.click(host.getByLabelText(/test mode/i))
    click(/missing vowels/i)
  }

  it('starts the round music with the clock, not with the category card', () => {
    openVowels()
    // The card is up but the clock has not been started.
    expect(player.getByText('Board games')).toBeDefined()
    expect(audioSince()).toEqual([])

    click(/start "Board games"/i)
    expect(audioSince()).toEqual([
      `play music${MISSING_VOWELS_SECONDS}.mp3`,
      'play vowels-clue.mp3',
    ])
  })

  it('gives round 4 its own buzzer, and says nothing when a clue is passed', () => {
    openVowels()
    click(/start "Board games"/i)
    audioSince()

    fireEvent.keyDown(window, { key: 'a' })
    expect(audioSince()).toEqual(['play vowels-buzzer.mp3'])

    // Wrong: the clue goes straight to the other team, who never buzzed.
    fireEvent.keyDown(window, { key: 'x' })
    expect(player.getByText(/Over to Team B/i)).toBeDefined()
    expect(audioSince()).toEqual([])

    // Wrong again, so the answer goes up - and the next clue is cued.
    fireEvent.keyDown(window, { key: 'x' })
    expect(audioSince()).toEqual([])
    fireEvent.keyDown(window, { key: ' ' })
    expect(audioSince()).toEqual(['play vowels-clue.mp3'])
  })

  it('sounds the end of the round clock over music still playing', () => {
    vi.useFakeTimers()
    try {
      openVowels()
      click(/start "Board games"/i)
      audioSince()

      act(() => {
        vi.advanceTimersByTime((MISSING_VOWELS_SECONDS + 2) * 1000)
      })

      const heard = audioSince()
      expect(heard).toContain('play vowels-timer-end.mp3')
      // One clock, one track: the round ending does not cut it off.
      expect(heard.filter((entry) => entry.includes('music'))).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('stops the bed and sounds the end when the last clue is played out', () => {
    openVowels()
    click(/start "Board games"/i)

    for (const [index, group] of game.rounds.missingVowels.entries()) {
      if (index > 0) fireEvent.keyDown(window, { key: ' ' }) // the next category
      for (const _ of group.items) {
        fireEvent.keyDown(window, { key: ' ' }) // nobody has it
        fireEvent.keyDown(window, { key: ' ' }) // and on
      }
    }

    expect(player.getByText('All clues played')).toBeDefined()
    const heard = audioSince()
    // The round ended before its clock did, so the bed is left playing under a
    // board with nothing on it - it is cut, and the round's ending is sounded.
    expect(heard).toContain(`pause music${MISSING_VOWELS_SECONDS}.mp3`)
    expect(heard).toContain('play vowels-timer-end.mp3')
  })

  it('runs the question clock out in silence, music still playing', () => {
    vi.useFakeTimers()
    try {
      renderMatch()
      click(/start the match/i)
      startRound()
      click(/two reeds/i)
      click(/reveal first clue/i)
      audioSince()

      act(() => {
        vi.advanceTimersByTime((CLUE_SET_SECONDS + 2) * 1000)
      })

      // Rounds 1 and 2 let the clock run out in silence - there is nothing to
      // announce, and the music is left to end itself.
      expect(audioSince()).toEqual([])

      // The chance has gone with the time: the buzz is closed, and all the
      // host is left with is handing the question to the opposition.
      const buzz = host.getByRole('button', { name: /out of time$/i })
      expect(buzz.hasAttribute('disabled')).toBe(true)
      expect(host.getByRole('button', { name: /out of time \/ pass/i })).toBeDefined()
    } finally {
      vi.useRealTimers()
    }
  })

  /*
   * A music question is the other side of the same rule. The bed under a words
   * question is as long as the clock and ends itself, but a clue is a
   * recording of its own length - and once the clock has closed the buzz there
   * is nobody left it can help, so the board stops it rather than playing a
   * question to a team that can no longer answer it.
   */
  it('cuts the clue when the question clock runs out', () => {
    vi.useFakeTimers()
    try {
      renderMatch({ game: musicGame() })
      click(/start the match/i)
      startRound()
      click(/two reeds/i)
      click(/reveal first clue/i)
      audioSince()

      act(() => {
        vi.advanceTimersByTime((CLUE_SET_SECONDS + 2) * 1000)
      })

      // Still in silence: the clock says nothing, it just stops the clue.
      expect(audioSince()).toEqual(['pause track-1'])

      // The pass has lost nothing - the room heard that clue, so it opens on
      // the second exactly as it would have done had the host passed early.
      click(/out of time \/ pass/i)
      expect(audioSince()).toEqual(['play clues-complete.mp3'])
      click(/play clue 2/i)
      expect(audioSince()).toEqual(['play track-2'])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('in French', () => {
  afterEach(() => setLang('en', { persist: false }))

  it('translates the waiting card, the hieroglyph picker and the round card on both screens', () => {
    setLang('fr', { persist: false })
    renderMatch({ skipStart: true })
    fireEvent.click(player.getByRole('button', { name: /^démarrer$/i }))

    expect(player.getByText(/joue en premier/)).toBeDefined()
    expect(player.getByText('contre')).toBeDefined()

    click(/lancer la partie/i)
    // The card in front of Connections.
    expect(player.getByText(roundIntro('connections'))).toBeDefined()
    expect(player.getByText('4 indices, une connexion.')).toBeDefined()
    expect(host.getByText('Manche 1 sur 4')).toBeDefined()

    startRound()
    expect(player.getByText(/choisissez un hiéroglyphe/)).toBeDefined()
    expect(host.getByText(/touches 1-6/)).toBeDefined()
  })
})
