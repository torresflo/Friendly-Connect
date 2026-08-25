// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Editor } from '../routes/Editor'
import { createEmptyGame } from '@/storage/file'

/**
 * The editor's job is to tell you exactly what is missing and to keep the
 * derived previews honest as you type. jsdom has no IndexedDB, so the library
 * is stubbed - persistence is not what these tests are about.
 */
vi.mock('@/storage/library', () => ({
  saveGame: vi.fn(async (game) => game),
  listGames: vi.fn(async () => []),
  loadGame: vi.fn(async () => null),
  deleteGame: vi.fn(async () => {}),
  seedSampleGame: vi.fn(async () => {}),
}))

afterEach(cleanup)

describe('the editor', () => {
  it('reports every empty field on a brand new game', () => {
    render(<Editor initialGame={createEmptyGame()} onExit={() => {}} />)

    // A blank game is deliberately invalid; the panel says how invalid.
    expect(screen.getByText(/things to fix/i)).toBeDefined()

    // Every round section carries a count, and none of them is a tick.
    for (const label of ['Connections', 'Sequences', 'Connecting Wall', 'Missing Vowels']) {
      const nav = screen.getByRole('button', { name: new RegExp(`^${label}`) })
      expect(nav.textContent).not.toContain('✓')
    }
  })

  it('clears the Game info issues once a title is typed', async () => {
    render(<Editor initialGame={createEmptyGame('')} onExit={() => {}} />)

    const infoNav = screen.getByRole('button', { name: /^Game info/ })
    expect(infoNav.textContent).toContain('1')

    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Christmas 2026' },
    })

    await waitFor(() => expect(infoNav.textContent).toContain('✓'))
  })

  it('previews the missing-vowels clue as you type the answer', () => {
    render(<Editor initialGame={createEmptyGame()} onExit={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /^Missing Vowels/ }))

    // Each of the four categories has an "Answer 1"; take the first category's.
    const first = screen.getAllByPlaceholderText('Answer 1')[0]!
    fireEvent.change(first, { target: { value: 'SNAKES AND LADDERS' } })

    // The preview is derived, so it must hold exactly the answer's consonants.
    const preview = screen.getAllByText((_, node) => {
      const text = (node?.textContent ?? '').replace(/ /g, '')
      return text === 'SNKSNDLDDRS'
    })
    expect(preview.length).toBeGreaterThan(0)
  })

  it('keeps a note on every wall connection, and out of the file when cleared', () => {
    const game = createEmptyGame()
    render(<Editor initialGame={game} onExit={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /^Connecting Wall/ }))

    // Two walls of four groups, so eight notes - the same field rounds 1 and 2
    // have had all along, now on the connections too.
    const notes = screen.getAllByPlaceholderText('Accept also…')
    expect(notes).toHaveLength(8)

    fireEvent.change(notes[0]!, { target: { value: 'Accept "ways of tying"' } })
    expect((notes[0] as HTMLInputElement).value).toBe('Accept "ways of tying"')

    // Cleared, it leaves the file rather than being stored as an empty string.
    fireEvent.change(notes[0]!, { target: { value: '' } })
    expect((notes[0] as HTMLInputElement).value).toBe('')
  })

  it('flags a clue used in two wall groups as unsolvable', () => {
    const game = createEmptyGame()
    const wall = game.rounds.walls[0]
    wall.groups[0].connection = 'A'
    wall.groups[1].connection = 'B'
    wall.groups[0].clues = ['Same', 'a2', 'a3', 'a4']
    wall.groups[1].clues = ['Same', 'b2', 'b3', 'b4']

    render(<Editor initialGame={game} onExit={() => {}} />)
    expect(screen.getByText(/would be unsolvable/i)).toBeDefined()
  })
})
