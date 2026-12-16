import type { ClueBodies } from '@/engine/schema'

/**
 * A question as plain text, for the clipboard. Connections, Sequences and a
 * wall's connections are the same thing to someone writing them - four clues,
 * what links them, and the host's notes - so all three read and write this one
 * shape and a question can be moved between rounds, or to a text editor and
 * back.
 *
 *     Clue 1
 *     Clue 2
 *     Clue 3, which runs
 *       over two lines
 *     Clue 4
 *
 *     Answer
 *
 *     Notes, as many lines as they like
 *
 * There are no labels: position says what each line is. An empty clue is an
 * empty line, and an indented line continues the clue above it.
 */
export type QuestionText = {
  /** Always four; Sequences' fourth clue is the last of them. */
  clues: string[]
  answer: string
  notes: string | undefined
}

const CLUE_COUNT = 4
const INDENT = '  '

const isBlank = (line: string | undefined) => (line ?? '').trim() === ''

/** '' when there is nothing written in the question at all. */
export function formatQuestion({ clues, answer, notes }: QuestionText): string {
  const text = [...clues.map(formatClue), '', answer.trim(), '', (notes ?? '').trim()].join('\n')
  // Only the end: a blank line at the top is an empty first clue.
  return text.trimEnd()
}

function formatClue(clue: string): string {
  return clue
    .trim()
    .split('\n')
    .map((line, index) => (index === 0 || isBlank(line) ? line.trim() : INDENT + line.trim()))
    .join('\n')
}

/**
 * Reads a question back, or null when there is no text to read.
 *
 * Text laid out exactly as `formatQuestion` writes it keeps its empty clues.
 * Anything else was typed by hand, where blank lines are only spacing: the
 * first four entries are the clues, the next line the answer, the rest notes.
 */
export function parseQuestion(text: string): QuestionText | null {
  if (text.trim() === '') return null
  const lines = dedent(text.replace(/\r\n?/g, '\n').split('\n'))

  const exact = readClues(lines, false)
  if (isBlank(lines[exact.next]) && isBlank(lines[exact.next + 2])) {
    return finish(exact.clues, lines, exact.next + 1)
  }
  const loose = readClues(lines, true)
  return finish(loose.clues, lines, skipBlanks(lines, loose.next))
}

function finish(clues: string[], lines: string[], answerAt: number): QuestionText {
  return {
    clues,
    answer: (lines[answerAt] ?? '').trim(),
    notes: lines.slice(answerAt + 1).join('\n').trim() || undefined,
  }
}

function readClues(lines: string[], ignoreBlanks: boolean): { clues: string[]; next: number } {
  const clues: string[] = []
  let at = 0
  while (clues.length < CLUE_COUNT) {
    if (ignoreBlanks) at = skipBlanks(lines, at)
    const clue = [(lines[at++] ?? '').trim()]
    // Nothing but a continuation is ever indented, so one found past a blank
    // line still belongs to this clue, and so does the blank.
    while (clue[0] !== '') {
      const next = skipBlanks(lines, at)
      if (!/^\s/.test(lines[next] ?? '')) break
      clue.push(...lines.slice(at, next + 1).map((line) => line.trim()))
      at = next + 1
    }
    clues.push(clue.join('\n'))
  }
  return { clues, next: at }
}

function skipBlanks(lines: string[], from: number): number {
  let at = from
  while (at < lines.length && isBlank(lines[at])) at++
  return at
}

/** Text lifted out of an indented document is indented throughout. */
function dedent(lines: string[]): string[] {
  const indents = lines.filter((line) => !isBlank(line)).map((line) => line.search(/\S/))
  const common = Math.min(...indents)
  return lines.map((line) => (isBlank(line) ? '' : line.slice(common)))
}

/**
 * The words of a clue. A picture or a piece of music has none but its caption,
 * which is also the only part of it a text editor could hold.
 */
export function clueWords(body: ClueBodies): string {
  return 'text' in body ? body.text : (body.caption ?? '')
}

/** Writes a clue's words in place, leaving any picture or music where it is. */
export function setClueWords(body: ClueBodies, words: string): void {
  if ('text' in body) body.text = words
  // A caption is a single line, and a blank one is no caption.
  else body.caption = words.replace(/\s*\n\s*/g, ' ') || undefined
}
