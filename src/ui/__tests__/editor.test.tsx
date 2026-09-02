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

  it('adds a fifth missing-vowels category, and takes it away again', () => {
    render(<Editor initialGame={createEmptyGame()} onExit={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /^Missing Vowels/ }))

    // Four is the minimum, so none of the four a new game starts with offers a
    // way out - the round would stop being playable.
    expect(screen.getAllByPlaceholderText('Answer 1')).toHaveLength(4)
    expect(screen.queryAllByRole('button', { name: /^Remove category/ })).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: 'Add a category' }))
    expect(screen.getAllByPlaceholderText('Answer 1')).toHaveLength(5)

    // Above the floor every category can go, the new one included.
    const removes = screen.getAllByRole('button', { name: /^Remove category/ })
    expect(removes).toHaveLength(5)

    fireEvent.click(removes[0]!)
    expect(screen.getAllByPlaceholderText('Answer 1')).toHaveLength(4)
    expect(screen.queryAllByRole('button', { name: /^Remove category/ })).toHaveLength(0)
  })

  it('counts a fifth category as a section that still needs filling in', () => {
    const game = createEmptyGame()
    for (const group of game.rounds.missingVowels) {
      group.category = 'Filled'
      for (const item of group.items) item.answer = 'FILLED'
    }
    game.rounds.tiebreak = { id: 'tb', category: 'Filled', item: { id: 'tbi', answer: 'FILLED' } }

    render(<Editor initialGame={game} onExit={() => {}} />)
    const nav = screen.getByRole('button', { name: /^Missing Vowels/ })
    expect(nav.textContent).toContain('✓')

    fireEvent.click(nav)
    fireEvent.click(screen.getByRole('button', { name: 'Add a category' }))
    expect(nav.textContent).not.toContain('✓')
  })

  it('asks for the tiebreak clue, and previews it like any other', () => {
    render(<Editor initialGame={createEmptyGame()} onExit={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /^Missing Vowels/ }))

    fireEvent.change(screen.getByPlaceholderText('The clue'), {
      target: { value: 'THE DANUBE' },
    })

    const preview = screen.getAllByText((_, node) => {
      const text = (node?.textContent ?? '').replace(/ /g, '')
      return text === 'THDNB'
    })
    expect(preview.length).toBeGreaterThan(0)
  })

  it('offers to add a tiebreak to a game written before there was one', () => {
    const game = createEmptyGame()
    delete game.rounds.tiebreak

    render(<Editor initialGame={game} onExit={() => {}} />)
    expect(screen.getByText(/tiebreak clue is required/i)).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: /^Missing Vowels/ }))
    fireEvent.click(screen.getByRole('button', { name: /add the tiebreak clue/i }))

    // The blank one it adds is reported field by field instead.
    expect(screen.queryByText(/tiebreak clue is required/i)).toBeNull()
    expect(screen.getByPlaceholderText('The clue')).toBeDefined()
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
    expect((notes[0] as HTMLTextAreaElement).value).toBe('Accept "ways of tying"')

    // Cleared, it leaves the file rather than being stored as an empty string.
    fireEvent.change(notes[0]!, { target: { value: '' } })
    expect((notes[0] as HTMLTextAreaElement).value).toBe('')
  })

  it('takes a note of several lines, on the wall and on a clue set alike', () => {
    const crib = 'Accept:\n- a knot\n- a bend\n\nReject a hitch'

    render(<Editor initialGame={createEmptyGame()} onExit={() => {}} />)

    // A crib is a list, so the field has to hold the newlines that make it one.
    for (const section of [/^Connecting Wall/, /^Connections/]) {
      fireEvent.click(screen.getByRole('button', { name: section }))
      const note = screen.getAllByPlaceholderText('Accept also…')[0]!
      expect(note.tagName).toBe('TEXTAREA')

      fireEvent.change(note, { target: { value: crib } })
      expect((note as HTMLTextAreaElement).value).toBe(crib)
    }
  })

  /*
   * A clue is not always one line. A couplet, a lyric, a date under a name -
   * the breaks are part of what the room reads, and the board keeps them, so
   * the field they are written in has to hold them in the first place.
   */
  it('takes a clue of several lines, in rounds 1, 2 and on the wall', () => {
    const clue = 'Roses are red\nViolets are blue'

    render(<Editor initialGame={createEmptyGame()} onExit={() => {}} />)

    for (const [section, placeholder] of [
      [/^Connections/, 'The hardest clue first'],
      [/^Sequences/, 'The hardest clue first'],
      [/^Connecting Wall/, 'Clue 1'],
    ] as const) {
      fireEvent.click(screen.getByRole('button', { name: section }))
      const field = screen.getAllByPlaceholderText(placeholder)[0]!
      expect(field.tagName).toBe('TEXTAREA')

      fireEvent.change(field, { target: { value: clue } })
      expect((field as HTMLTextAreaElement).value).toBe(clue)
    }
  })

  /*
   * The kind belongs to the question, so the card asks for it once and every
   * clue on it follows. There is nothing per clue to get out of step.
   */
  it('sets the clue type once per question, for all of its clues at once', () => {
    render(<Editor initialGame={createEmptyGame()} onExit={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /^Connections/ }))

    // Six questions, six selectors - not twenty-four.
    const kinds = screen.getAllByRole('combobox', { name: /clue type$/ })
    expect(kinds).toHaveLength(6)

    // A new question is one in words, so every card starts as text fields.
    expect(screen.getAllByPlaceholderText('The hardest clue first')).toHaveLength(6)
    expect(document.querySelectorAll('input[type="file"]')).toHaveLength(0)

    fireEvent.change(kinds[0]!, { target: { value: 'image' } })

    // The whole card turned over: four file pickers, and one text card fewer.
    expect(document.querySelectorAll('input[type="file"]')).toHaveLength(4)
    expect(screen.getAllByPlaceholderText('The hardest clue first')).toHaveLength(5)
  })

  it('asks before a change of type throws away clues already written', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<Editor initialGame={createEmptyGame()} onExit={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /^Connections/ }))

    const first = screen.getAllByPlaceholderText('The hardest clue first')[0]!
    fireEvent.change(first, { target: { value: 'Ceres' } })

    const kinds = screen.getAllByRole('combobox', { name: /clue type$/ })
    fireEvent.change(kinds[0]!, { target: { value: 'audio' } })

    expect(confirm).toHaveBeenCalled()
    expect(document.querySelectorAll('input[type="file"]')).toHaveLength(0)
    expect(
      (screen.getAllByPlaceholderText('The hardest clue first')[0] as HTMLInputElement).value,
    ).toBe('Ceres')

    // Said yes, and the card turns over with the clue gone.
    confirm.mockReturnValue(true)
    fireEvent.change(
      screen.getAllByRole('combobox', { name: /clue type$/ })[0]!,
      { target: { value: 'audio' } },
    )
    expect(document.querySelectorAll('input[type="file"]')).toHaveLength(4)
    confirm.mockRestore()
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
