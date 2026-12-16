import { describe, expect, it } from 'vitest'
import { formatQuestion, parseQuestion, setClueWords, type QuestionText } from '../questionText'

const full: QuestionText = {
  clues: ['Granny', 'Reef', 'Bowline', 'Sheepshank'],
  answer: 'Knots',
  notes: 'Accept:\n- ways of tying\n  - rope\n\nReject a hitch',
}

describe('a question as plain text', () => {
  it('has no labels, only the words', () => {
    expect(formatQuestion(full)).toBe(
      'Granny\nReef\nBowline\nSheepshank\n\nKnots\n\nAccept:\n- ways of tying\n  - rope\n\nReject a hitch',
    )
  })

  it.each<[string, QuestionText]>([
    ['a full question', full],
    ['no notes', { ...full, notes: undefined }],
    ['notes but no answer', { ...full, answer: '' }],
    ['a missing clue', { ...full, clues: ['Granny', '', 'Bowline', 'Sheepshank'] }],
    ['a missing first clue', { ...full, clues: ['', 'Reef', 'Bowline', 'Sheepshank'] }],
    ['a missing last clue', { ...full, clues: ['Granny', 'Reef', 'Bowline', ''] }],
    ['one clue only', { clues: ['Granny', '', '', ''], answer: '', notes: undefined }],
    ['an answer only', { clues: ['', '', '', ''], answer: 'Knots', notes: undefined }],
    [
      'clues of several lines',
      { ...full, clues: ['Roses\nare\n\nred', 'Reef', 'Bowline', 'Violets\nare blue'] },
    ],
  ])('survives the round trip: %s', (_, question) => {
    expect(parseQuestion(formatQuestion(question))).toEqual(question)
    // What Notepad puts on the clipboard.
    expect(parseQuestion(formatQuestion(question).replace(/\n/g, '\r\n'))).toEqual(question)
  })

  it.each([
    ['no blank lines', 'Granny\nReef\nBowline\nSheepshank\nKnots\nA note'],
    ['a blank line everywhere', 'Granny\n\nReef\n\nBowline\n\nSheepshank\n\nKnots\n\nA note'],
    ['extra blank lines', '\nGranny\nReef\nBowline\nSheepshank\n\n\nKnots\nA note\n\n'],
    ['indented throughout', '  Granny\n  Reef\n  Bowline\n  Sheepshank\n\n  Knots\n\n  A note'],
  ])('reads hand-typed text with %s', (_, text) => {
    expect(parseQuestion(text)).toEqual({ ...full, notes: 'A note' })
  })

  it('finds no question in an empty clipboard', () => {
    expect(parseQuestion(' \n\n')).toBeNull()
  })

  it('writes a picture clue to its caption and keeps the picture', () => {
    const body = { dataUrl: 'data:image/png;base64,AA', caption: 'Mars' }
    setClueWords(body, 'Venus\nby night')
    expect(body).toEqual({ dataUrl: 'data:image/png;base64,AA', caption: 'Venus by night' })
  })
})
