// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Play } from '../routes/Play'
import { parseGameFile } from '@/storage/file'
import { missingVowelsDisplay } from '@/engine/vowels'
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

beforeAll(() => {
  // jsdom implements neither, and useSound / useFullscreen touch both.
  window.HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined)
  window.HTMLMediaElement.prototype.pause = vi.fn()
  Object.defineProperty(document, 'fullscreenElement', { value: null, writable: true })
})

afterEach(cleanup)

function click(name: RegExp) {
  fireEvent.click(screen.getByRole('button', { name }))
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

    // First clue, worth five.
    click(/reveal first clue/i)
    expect(screen.getByText('Ceres')).toBeDefined()
    expect(screen.getByRole('button', { name: /correct \(\+5\)/i })).toBeDefined()

    // A second clue drops it to three.
    click(/next clue/i)
    expect(screen.getByText('Pallas')).toBeDefined()
    click(/correct \(\+3\)/i)

    expect(screen.getByText('The first four asteroids to be discovered')).toBeDefined()
    expect(screen.getByLabelText('Team A score').textContent).toBe('3')
  })

  it('offers the opposition a bonus after a wrong answer', () => {
    render(<Play game={game} onExit={() => {}} />)
    click(/start the match/i)
    click(/two reeds/i)
    click(/reveal first clue/i)
    click(/wrong \/ out of time/i)

    expect(screen.getByText(/one bonus point/i)).toBeDefined()
    expect(screen.getByRole('button', { name: /bonus correct/i })).toBeDefined()
  })

  it('shows the clock and the value of the question on the newest clue', () => {
    render(<Play game={game} onExit={() => {}} />)
    click(/start the match/i)
    click(/two reeds/i)

    // Nothing revealed yet, so there is no clock riding on a clue.
    expect(screen.queryByRole('progressbar')).toBeNull()

    click(/reveal first clue/i)
    const bar = screen.getByRole('progressbar')
    expect(bar.getAttribute('aria-valuenow')).toBe('40')
    expect(bar.textContent).toMatch(/5 points/i)

    // The second clue takes the bar with it, and the value drops.
    click(/next clue/i)
    expect(screen.getByRole('progressbar').textContent).toMatch(/3 points/i)
  })

  it('keeps the keyboard shortcuts working', () => {
    render(<Play game={game} onExit={() => {}} />)
    click(/start the match/i)

    // 1 picks the first hieroglyph, Space reveals.
    fireEvent.keyDown(window, { key: '1' })
    fireEvent.keyDown(window, { key: ' ' })
    expect(screen.getByText('Ceres')).toBeDefined()

    // C marks it correct.
    fireEvent.keyDown(window, { key: 'c' })
    expect(screen.getByText('The first four asteroids to be discovered')).toBeDefined()
  })
})

describe('the connecting wall', () => {
  /** Fast-forwards past rounds 1 and 2 by playing every question out. */
  function skipToWall() {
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
    const groups = [
      ['Revolver', 'Help!', 'Let It Be', 'Rubber Soul'],
      ['Navy', 'Cobalt', 'Teal', 'Azure'],
      ['Bowline', 'Reef', 'Windsor', 'Clove hitch'],
    ]
    for (const group of groups) {
      for (const clue of group) {
        fireEvent.click(screen.getByRole('button', { name: clue }))
      }
    }

    expect(screen.getByText(/connection 1 of 4/i)).toBeDefined()
    for (let i = 0; i < 4; i++) click(/connection correct/i)

    expect(screen.getByText(/10 points to Team A/i)).toBeDefined()
    expect(screen.getByText(/perfect wall/i)).toBeDefined()
  })
})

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
    for (const groups of WALL_GROUPS) {
      for (const group of groups) {
        for (const clue of group) {
          fireEvent.click(screen.getByRole('button', { name: clue }))
        }
      }
      for (let i = 0; i < 4; i++) click(/connection correct/i)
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
})
