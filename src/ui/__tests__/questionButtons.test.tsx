// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createEmptyGame } from '@/storage/file'
import { Editor } from '../routes/Editor'

vi.mock('@/storage/library', () => ({ saveGame: vi.fn(async (game) => game) }))

const TEXT = 'Granny\nReef\nBowline\nSheepshank\n\nKnots\n\nAccept:\n- ways of tying'

let clipboard = ''

beforeEach(() => {
  clipboard = ''
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (text: string) => void (clipboard = text),
      readText: async () => clipboard,
    },
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const open = (section: RegExp) => fireEvent.click(screen.getByRole('button', { name: section }))
const button = (name: RegExp) => screen.getAllByRole('button', { name })[0] as HTMLButtonElement
const shown = (value: string) =>
  screen.queryAllByDisplayValue((_, el) => (el as HTMLInputElement).value === value)

describe('copy, paste and clear in the editor', () => {
  it('carries one question through all three rounds', async () => {
    render(<Editor initialGame={createEmptyGame()} onExit={() => {}} />)
    clipboard = TEXT

    for (const section of [/^Connections/, /^Sequences/, /^Connecting Wall/]) {
      open(section)
      // Nothing written yet, so nothing to copy and nothing to ask about.
      expect(button(/^Copy /).disabled).toBe(true)
      fireEvent.click(button(/^Paste into /))
      await waitFor(() => expect(shown('Knots')).toHaveLength(1))
      for (const clue of ['Granny', 'Reef', 'Bowline', 'Sheepshank']) {
        expect(shown(clue)).toHaveLength(1)
      }
      expect(shown('Accept:\n- ways of tying')).toHaveLength(1)

      clipboard = ''
      fireEvent.click(button(/^Copy /))
      await waitFor(() => expect(clipboard).toBe(TEXT))
    }
  })

  it('asks before replacing what is written', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const game = createEmptyGame()
    game.rounds.connections[0]!.answer = 'Mine'
    render(<Editor initialGame={game} onExit={() => {}} />)
    open(/^Connections/)
    clipboard = TEXT

    fireEvent.click(button(/^Paste into /))
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1))
    expect(shown('Mine')).toHaveLength(1)

    confirm.mockReturnValue(true)
    fireEvent.click(button(/^Paste into /))
    await waitFor(() => expect(shown('Knots')).toHaveLength(1))
    expect(shown('Mine')).toHaveLength(0)
  })

  it('clears a question in every round, once confirmed', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    render(<Editor initialGame={createEmptyGame()} onExit={() => {}} />)
    clipboard = TEXT

    for (const section of [/^Connections/, /^Sequences/, /^Connecting Wall/]) {
      open(section)
      expect(button(/^Clear /).disabled).toBe(true)
      fireEvent.click(button(/^Paste into /))
      await waitFor(() => expect(shown('Knots')).toHaveLength(1))

      confirm.mockReturnValue(false)
      fireEvent.click(button(/^Clear /))
      expect(shown('Knots')).toHaveLength(1)

      confirm.mockReturnValue(true)
      fireEvent.click(button(/^Clear /))
      for (const text of ['Granny', 'Reef', 'Bowline', 'Sheepshank', 'Knots']) {
        expect(shown(text)).toHaveLength(0)
      }
      expect(shown('Accept:\n- ways of tying')).toHaveLength(0)
      expect(button(/^Clear /).disabled).toBe(true)
    }
  })

  it('clears pictures too, and leaves a picture question one', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const game = createEmptyGame()
    const image = () => ({ dataUrl: 'data:image/png;base64,AA' })
    game.rounds.sequences[0] = {
      ...game.rounds.sequences[0]!,
      kind: 'image',
      clues: [image(), image(), image()],
      fourth: image(),
    }
    const { container } = render(<Editor initialGame={game} onExit={() => {}} />)
    open(/^Sequences/)
    const pictures = () => container.querySelectorAll('img[src^="data:"]')
    expect(pictures()).toHaveLength(4)

    fireEvent.click(button(/^Clear /))
    expect(pictures()).toHaveLength(0)
    expect(container.querySelectorAll('input[type="file"]')).toHaveLength(4)
  })

  it('says so when the clipboard cannot be read', async () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {})
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
    render(<Editor initialGame={createEmptyGame()} onExit={() => {}} />)
    open(/^Connections/)

    fireEvent.click(button(/^Paste into /))
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1))
  })
})
