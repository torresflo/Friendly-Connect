// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Play } from '../routes/Play'
import { timerFillFraction } from '../play/ClueSetRound'
import { parseGameFile } from '@/storage/file'
import { missingVowelsDisplay } from '@/engine/vowels'
import { formatClock } from '@/engine/machine/match'
import { CLUE_SET_SECONDS, MISSING_VOWELS_SECONDS, WALL_SECONDS } from '@/engine/scoring'
import type { GameFile } from '@/engine/schema'

/**
 * A smoke test that drives play mode the way a host would. The engine's own
 * tests prove the rules; this proves the screens actually mount, the host bar
 * offers the right buttons, and clicking them moves the match along.
 */

function loadSample(): GameFile {
  const raw = readFileSync(join(process.cwd(), 'public', 'sample-game.oc.json'), 'utf8')
  const result = parseGameFile(raw)
  if (!result.ok) throw new Error(result.error)
  return result.game
}

const game = loadSample()

/**
 * What the speakers were asked to do, oldest first: `play music45.mp3`,
 * `pause buzzer.mp3`. jsdom implements neither method, so the stubs that keep
 * useSound alive here double as the only window onto what it asked for.
 */
const audioLog: string[] = []

function trackOf(element: HTMLMediaElement): string {
  return element.src.split('/').pop() ?? ''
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

function click(name: RegExp) {
  fireEvent.click(screen.getByRole('button', { name }))
}

/** The board cell an element sits in: the timer slot's card plus its card. */
function cellOf(element: HTMLElement): HTMLElement {
  const cell = element.parentElement?.parentElement
  if (!cell) throw new Error('that element is not in a board cell')
  return cell
}

describe('play mode', () => {
  it('opens on the setup screen', () => {
    render(<Play game={game} onExit={() => {}} />)
    expect(screen.getByText('Sample Game')).toBeDefined()
    expect(screen.getByRole('button', { name: /start the match/i })).toBeDefined()
  })

  it('runs a Connections question from pick to answer', () => {
    render(<Play game={game} onExit={() => {}} />)
    click(/start the match/i)

    // The hieroglyph picker.
    expect(screen.getByText(/choose a hieroglyph/i)).toBeDefined()
    click(/two reeds/i)

    // First clue, worth five. Nobody can be marked right until they buzz.
    click(/reveal first clue/i)
    expect(screen.getByText('Ceres')).toBeDefined()
    expect(screen.queryByRole('button', { name: /correct/i })).toBeNull()
    expect(screen.getByRole('button', { name: /buzz \(\+5\)/i })).toBeDefined()

    // A second clue drops it to three, and the buzz freezes it there.
    click(/next clue/i)
    expect(screen.getByText('Pallas')).toBeDefined()
    click(/buzz \(\+3\)/i)
    expect(screen.queryByRole('button', { name: /next clue/i })).toBeNull()
    click(/correct \(\+3\)/i)

    expect(screen.getByText('The first four asteroids to be discovered')).toBeDefined()
    expect(screen.getByLabelText('Team A score').textContent).toBe('3')
  })

  it('shows every clue to the opposition after a wrong buzz', () => {
    render(<Play game={game} onExit={() => {}} />)
    click(/start the match/i)
    click(/two reeds/i)
    click(/reveal first clue/i)
    click(/buzz \(\+5\)/i)
    click(/wrong$/i)

    // The whole board goes up, and the answer is still under wraps.
    for (const clue of ['Ceres', 'Pallas', 'Juno', 'Vesta']) {
      expect(screen.getByText(clue)).toBeDefined()
    }
    expect(screen.queryByText('The first four asteroids to be discovered')).toBeNull()
    expect(screen.getByRole('button', { name: /bonus correct/i })).toBeDefined()
  })

  it('keeps the clock in the header, and off the picker', () => {
    render(<Play game={game} onExit={() => {}} />)
    click(/start the match/i)

    // No question up yet, so no clock.
    expect(screen.queryByText(formatClock(CLUE_SET_SECONDS))).toBeNull()

    click(/two reeds/i)
    expect(screen.getByText(formatClock(CLUE_SET_SECONDS)).closest('header')).not.toBeNull()
  })

  it('shows the clock and the value of the question on the newest clue', () => {
    render(<Play game={game} onExit={() => {}} />)
    click(/start the match/i)
    click(/two reeds/i)

    // Nothing revealed yet, so there is no clock riding on a clue.
    expect(screen.queryByRole('progressbar')).toBeNull()

    click(/reveal first clue/i)
    const bar = screen.getByRole('progressbar')
    expect(bar.getAttribute('aria-valuenow')).toBe(String(CLUE_SET_SECONDS))
    expect(bar.textContent).toMatch(/5 points/i)

    // The second clue takes the bar with it, and the value drops.
    click(/next clue/i)
    expect(screen.getByRole('progressbar').textContent).toMatch(/3 points/i)

    // The buzz holds it at three; the bonus reads one; the answer clears it.
    click(/buzz \(\+3\)/i)
    expect(screen.getByRole('progressbar').textContent).toMatch(/3 points/i)
    click(/wrong$/i)
    expect(screen.getByRole('progressbar').textContent).toMatch(/1 point/i)
    click(/no bonus/i)
    expect(screen.queryByRole('progressbar')).toBeNull()
  })

  it('moves the points plate onto the "?" for a Sequences bonus', () => {
    render(<Play game={game} onExit={() => {}} />)
    click(/start the match/i)

    // Play Connections out so Sequences opens.
    for (let question = 0; question < 6; question++) {
      fireEvent.keyDown(window, { key: String(question + 1) })
      fireEvent.keyDown(window, { key: ' ' }) // reveal
      fireEvent.keyDown(window, { key: 'x' }) // out of time
      fireEvent.keyDown(window, { key: 'x' }) // no bonus
      fireEvent.keyDown(window, { key: ' ' }) // next question
    }

    fireEvent.keyDown(window, { key: '1' })
    fireEvent.keyDown(window, { key: ' ' }) // reveal the first clue

    // While the clues are coming out the plate rides the newest one.
    expect(cellOf(screen.getByRole('progressbar')).textContent).not.toMatch(/^\?/)

    fireEvent.keyDown(window, { key: 'x' }) // passed to the other team

    // The bonus is a naming job, so the plate sits over the "?" instead.
    const bar = screen.getByRole('progressbar')
    expect(bar.textContent).toMatch(/1 point/i)
    expect(cellOf(bar).textContent).toMatch(/\?$/)
  })

  it('keeps the keyboard shortcuts working', () => {
    render(<Play game={game} onExit={() => {}} />)
    click(/start the match/i)

    // 1 picks the first hieroglyph, Space reveals.
    fireEvent.keyDown(window, { key: '1' })
    fireEvent.keyDown(window, { key: ' ' })
    expect(screen.getByText('Ceres')).toBeDefined()

    // B buzzes, then C marks it correct.
    fireEvent.keyDown(window, { key: 'b' })
    fireEvent.keyDown(window, { key: 'c' })
    expect(screen.getByText('The first four asteroids to be discovered')).toBeDefined()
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
    render(<Play game={game} onExit={() => {}} />)
    click(/start the match/i)
    for (let round = 0; round < 2; round++) {
      for (let question = 0; question < 6; question++) {
        fireEvent.keyDown(window, { key: String(question + 1) })
        fireEvent.keyDown(window, { key: ' ' }) // reveal
        fireEvent.keyDown(window, { key: 'x' }) // wrong
        fireEvent.keyDown(window, { key: 'x' }) // no bonus
        fireEvent.keyDown(window, { key: ' ' }) // next question
      }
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
    expect(screen.getByText(/choose your wall/i)).toBeDefined()
    expect(screen.queryByText('Revolver')).toBeNull()

    // Two walls on offer, not the six hieroglyphs of rounds 1 and 2.
    expect(screen.getAllByRole('button', { name: /^(Lion|Water)$/ })).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: 'Lion' }))
    // Picked, but not up: the board waits for the host like a clue card does.
    expect(screen.queryByText('Revolver')).toBeNull()

    fireEvent.keyDown(window, { key: ' ' })
    expect(screen.getByText('Revolver')).toBeDefined()
  })

  it('leaves the second team only the wall the first did not take', () => {
    reachWall()
    fireEvent.click(screen.getByRole('button', { name: 'Water' }))
    fireEvent.keyDown(window, { key: ' ' }) // reveal the wall
    // Solve it outright, name all four, then hand over.
    for (const group of WALL_GROUPS[1]!) {
      for (const clue of group) {
        fireEvent.click(screen.getByRole('button', { name: clue }))
      }
    }
    nameAllConnections()
    fireEvent.keyDown(window, { key: ' ' })

    expect(screen.getByRole('button', { name: 'Lion' }).hasAttribute('disabled')).toBe(false)
    expect(screen.getByRole('button', { name: 'Water' }).hasAttribute('disabled')).toBe(true)
  })

  it('lays out sixteen tiles and locks a correct group', () => {
    skipToWall()
    expect(screen.getByText('Revolver')).toBeDefined()

    // A real group from the sample game's first wall.
    for (const clue of ['Revolver', 'Help!', 'Let It Be', 'Rubber Soul']) {
      fireEvent.click(screen.getByRole('button', { name: clue }))
    }

    // Locked tiles are no longer buttons.
    expect(screen.queryByRole('button', { name: 'Revolver' })).toBeNull()
    expect(screen.getByText('Revolver')).toBeDefined()
  })

  it('reaches the naming stage and scores a perfect wall as 10', () => {
    skipToWall()
    for (const group of WALL_GROUPS[0]!) {
      for (const clue of group) {
        fireEvent.click(screen.getByRole('button', { name: clue }))
      }
    }

    expect(screen.getByText(/connection 1 of 4/i)).toBeDefined()
    nameAllConnections()

    expect(screen.getByText(/10 points to Team A/i)).toBeDefined()
    expect(screen.getByText(/perfect wall/i)).toBeDefined()
  })

  it('keeps every connection back until the host shows it, one at a time', () => {
    skipToWall()
    for (const group of WALL_GROUPS[0]!) {
      for (const clue of group) {
        fireEvent.click(screen.getByRole('button', { name: clue }))
      }
    }

    // The wall is solved, so nothing is left to work out - and nothing is up.
    expect(screen.getByText(/connection 1 of 4/i)).toBeDefined()
    for (const connection of WALL_CONNECTIONS) {
      expect(screen.queryByText(connection)).toBeNull()
    }
    // No verdict to give until there is something on the board.
    expect(screen.queryByRole('button', { name: /connection correct/i })).toBeNull()

    fireEvent.keyDown(window, { key: ' ' })
    expect(screen.getAllByText(WALL_CONNECTIONS[0]!).length).toBeGreaterThan(0)
    expect(screen.queryByText(WALL_CONNECTIONS[1]!)).toBeNull()

    click(/connection correct/i)
    expect(screen.getByText(/connection 2 of 4/i)).toBeDefined()
    expect(screen.queryByText(WALL_CONNECTIONS[1]!)).toBeNull()
  })

  it('offers the solved wall, then the connections, when the lives go', () => {
    skipToWall()

    // Two groups resolved, then three wrong attempts: the lives are spent.
    for (const group of WALL_GROUPS[0]!.slice(0, 2)) {
      for (const clue of group) fireEvent.click(screen.getByRole('button', { name: clue }))
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      for (const clue of ['Bowline', 'Reef', 'Windsor', 'Baltic']) {
        fireEvent.click(screen.getByRole('button', { name: clue }))
      }
    }

    // The wall has stopped, but nothing has moved on: the eight tiles the team
    // never grouped are still where they left them, and nothing is named.
    expect(screen.queryByText(/connection 1 of 4/i)).toBeNull()
    expect(screen.getByRole('button', { name: 'Bowline' })).toBeDefined()

    click(/show the solved wall/i)
    // Every tile is in its group now, so none of them is a button any more.
    expect(screen.queryByRole('button', { name: 'Bowline' })).toBeNull()
    expect(screen.getByText('Bowline')).toBeDefined()
    // The wall came out; its connections did not.
    for (const connection of WALL_CONNECTIONS) {
      expect(screen.queryByText(connection)).toBeNull()
    }

    click(/ask for the connections/i)
    expect(screen.getByText(/connection 1 of 4/i)).toBeDefined()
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
    render(<Play game={game} onExit={() => {}} />)
    click(/start the match/i)

    // Play out both clue-set rounds, failing every question.
    for (let round = 0; round < 2; round++) {
      for (let question = 0; question < 6; question++) {
        fireEvent.keyDown(window, { key: String(question + 1) })
        fireEvent.keyDown(window, { key: ' ' }) // reveal
        fireEvent.keyDown(window, { key: 'x' }) // wrong
        fireEvent.keyDown(window, { key: 'x' }) // no bonus
        fireEvent.keyDown(window, { key: ' ' }) // next question
      }
    }

    // Solve both walls: three groups resolves the fourth and ends the stage.
    for (const [index, groups] of WALL_GROUPS.entries()) {
      // Team A takes the Lion, so Team B is left with the Water.
      fireEvent.keyDown(window, { key: String(index + 1) })
      fireEvent.keyDown(window, { key: ' ' }) // reveal the wall
      for (const group of groups) {
        for (const clue of group) {
          fireEvent.click(screen.getByRole('button', { name: clue }))
        }
      }
      nameAllConnections()
      fireEvent.keyDown(window, { key: ' ' }) // on to the next wall / round
    }

    // The first category card.
    expect(screen.getByText('Board games')).toBeDefined()
    fireEvent.keyDown(window, { key: ' ' })

    // The clue is on the board as the engine derives it - vowels gone.
    const firstItem = game.rounds.missingVowels[0]!.items[0]
    expect(firstItem.answer).toBe('SNAKES AND LADDERS')
    expect(screen.getByText(missingVowelsDisplay(firstItem))).toBeDefined()

    // Team B buzzes and gets it.
    fireEvent.keyDown(window, { key: 'l' })
    expect(screen.getByText(/Team B buzzed in/i)).toBeDefined()
    fireEvent.keyDown(window, { key: 'c' })

    // 10 for their perfect wall, plus the point they just won.
    expect(screen.getByLabelText('Team B score').textContent).toBe('11')
    expect(screen.getByLabelText('Team A score').textContent).toBe('10')
  })

  /*
   * The rest of the round is quicker to reach through test mode, which
   * unlocks the round without changing a single rule inside it.
   */
  function openVowels() {
    render(<Play game={game} onExit={() => {}} />)
    fireEvent.click(screen.getByLabelText(/test mode/i))
    click(/missing vowels/i)
  }

  it('counts nothing on screen, and hangs its clock in the header', () => {
    openVowels()
    // The clock is up from the moment the round opens - it runs through the
    // category card, so the card has to show it.
    expect(screen.getByText('Board games')).toBeDefined()
    expect(screen.getByText(formatClock(MISSING_VOWELS_SECONDS))).toBeDefined()
    expect(screen.queryByText(/category\s*\d/i)).toBeNull()

    fireEvent.keyDown(window, { key: ' ' })
    expect(screen.queryByText(/category\s*\d/i)).toBeNull()
    // No "3 of 16" either: nothing on this board is numbered.
    expect(screen.queryByText(/\d+\s+of\s+\d+/i)).toBeNull()
  })

  it('hands a missed clue straight to the other team, with no second buzz', () => {
    openVowels()
    fireEvent.keyDown(window, { key: ' ' }) // start the category
    fireEvent.keyDown(window, { key: 'a' }) // Team A buzzes
    fireEvent.keyDown(window, { key: 'x' }) // and misses

    expect(screen.getByText(/over to team b/i)).toBeDefined()
    fireEvent.keyDown(window, { key: 'c' }) // Team B answers on the spot
    expect(screen.getByLabelText('Team A score').textContent).toBe('-1')
    expect(screen.getByLabelText('Team B score').textContent).toBe('1')
  })

  it('shows the answer before moving on from a skipped clue', () => {
    openVowels()
    fireEvent.keyDown(window, { key: ' ' }) // start the category
    const items = game.rounds.missingVowels[0]!.items

    fireEvent.keyDown(window, { key: ' ' }) // nobody has it
    expect(screen.getByText(items[0]!.answer)).toBeDefined()

    fireEvent.keyDown(window, { key: ' ' }) // and on to the next one
    expect(screen.getByText(missingVowelsDisplay(items[1]!))).toBeDefined()
  })
})

describe('test mode', () => {
  /** Turns the switch on at setup and opens a round from the panel. */
  function launch(round: RegExp) {
    render(<Play game={game} onExit={() => {}} />)
    fireEvent.click(screen.getByLabelText(/test mode/i))
    click(round)
  }

  it('opens the wall without playing rounds 1 and 2', () => {
    launch(/connecting wall/i)
    click(/^Lion$/)
    click(/reveal the wall/i)
    expect(screen.getByText('Revolver')).toBeDefined()
    expect(screen.getByLabelText('Team A score').textContent).toBe('0')
  })

  it('opens Missing Vowels without playing the wall', () => {
    launch(/missing vowels/i)
    expect(screen.getByText('Board games')).toBeDefined()
  })

  it('shows every connection on the wall while it is still being solved', () => {
    launch(/connecting wall/i)
    click(/^Lion$/)
    click(/reveal the wall/i)
    for (const connection of WALL_CONNECTIONS) {
      expect(screen.getAllByText(connection)).toHaveLength(4)
    }
  })

  it('changes no rule: a wrong four still fails to lock', () => {
    launch(/connecting wall/i)
    click(/^Lion$/)
    click(/reveal the wall/i)
    for (const clue of ['Revolver', 'Navy', 'Bowline', 'Baltic']) {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${clue}`) }))
    }
    // All four are still loose, so all four are still buttons.
    expect(screen.getByRole('button', { name: /^Revolver/ })).toBeDefined()
  })

  it('jumps between rounds mid-match, and the bar can be switched off', () => {
    launch(/connecting wall/i)
    click(/^Sequences$/)
    expect(screen.getByText(/choose a hieroglyph/i)).toBeDefined()

    click(/leave test mode/i)
    expect(screen.queryByRole('button', { name: /^Sequences$/ })).toBeNull()
  })
})

describe('sound', () => {
  /**
   * The music is picked by the clock rather than by the round, and rounds 1
   * and 2 hand it to the question: it starts on the first clue and is left to
   * finish on its own, so the clock running out does not cut it off.
   */
  it('starts the question music on the first clue and cues each one after it', () => {
    render(<Play game={game} onExit={() => {}} />)
    click(/start the match/i)
    click(/two reeds/i)
    // The picker is silent - nothing has a clock yet.
    expect(audioSince()).toEqual([])

    click(/reveal first clue/i)
    expect(audioSince()).toEqual([`play music${CLUE_SET_SECONDS}.mp3`, 'play clue.mp3'])

    // A second clue is cued, and does not disturb the music under it.
    click(/next clue/i)
    expect(audioSince()).toEqual(['play clue.mp3'])
  })

  it('cuts the music on a buzz, and marks the board filling up', () => {
    render(<Play game={game} onExit={() => {}} />)
    click(/start the match/i)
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
    render(<Play game={game} onExit={() => {}} />)
    click(/start the match/i)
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

  /** Opens the wall from the test-mode panel and takes the Lion. */
  function openWall() {
    render(<Play game={game} onExit={() => {}} />)
    fireEvent.click(screen.getByLabelText(/test mode/i))
    click(/connecting wall/i)
    click(/^Lion$/)
  }

  /** In test mode every tile carries its connection, so match on the clue. */
  function tile(clue: string) {
    return screen.getByRole('button', { name: new RegExp(`^${clue}`) })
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
    render(<Play game={game} onExit={() => {}} />)
    fireEvent.click(screen.getByLabelText(/test mode/i))
    click(/missing vowels/i)
  }

  it('starts the round music with the clock, not with the category card', () => {
    openVowels()
    // The card is up but the clock has not been started.
    expect(screen.getByText('Board games')).toBeDefined()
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
    expect(screen.getByText(/Over to Team B/i)).toBeDefined()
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

  it('runs the question clock out in silence, music still playing', () => {
    vi.useFakeTimers()
    try {
      render(<Play game={game} onExit={() => {}} />)
      click(/start the match/i)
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
      const buzz = screen.getByRole('button', { name: /out of time$/i })
      expect(buzz.hasAttribute('disabled')).toBe(true)
      expect(screen.getByRole('button', { name: /out of time \/ pass/i })).toBeDefined()
    } finally {
      vi.useRealTimers()
    }
  })
})
