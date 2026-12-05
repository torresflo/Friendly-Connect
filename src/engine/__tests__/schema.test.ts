import { describe, expect, it } from 'vitest'
import { cluesOf, crossFieldIssues, fourthClue, validateGame } from '../schema'
import { createEmptyGame, parseGameFile } from '@/storage/file'
import { makeGame, makeVowelsGroup } from './fixture'

describe('validateGame', () => {
  it('passes a complete game', () => {
    expect(validateGame(makeGame())).toEqual([])
  })

  it('reports a blank game as unplayable', () => {
    expect(validateGame(createEmptyGame()).length).toBeGreaterThan(0)
  })

  it('routes each issue to the editor section that owns it', () => {
    const game = makeGame()
    game.rounds.connections[0]!.answer = ''
    const issues = validateGame(game)
    expect(issues.some((issue) => issue.section === 'connections')).toBe(true)
  })
})

describe('the language of a game', () => {
  it('is optional, so files written before it existed still play', () => {
    const game = makeGame()
    delete game.language
    expect(validateGame(game)).toEqual([])
  })

  it('takes French or English and nothing else', () => {
    expect(validateGame({ ...makeGame(), language: 'fr' })).toEqual([])
    const issues = validateGame({ ...makeGame(), language: 'de' })
    expect(issues.map((issue) => issue.path)).toEqual(['language'])
    expect(issues[0]!.section).toBe('info')
  })
})

describe('the kind of a question', () => {
  it('is stored once, on the question, and joined back onto every clue', () => {
    const game = makeGame()
    expect(cluesOf(game.rounds.connections[0]!)).toEqual([
      { kind: 'text', text: 'C0 1' },
      { kind: 'text', text: 'C0 2' },
      { kind: 'text', text: 'C0 3' },
      { kind: 'text', text: 'C0 4' },
    ])
    expect(fourthClue(game.rounds.sequences[0]!)).toEqual({ kind: 'text', text: 'S0 4' })
  })

  /*
   * The shape is what forbids a mixture, not a cross-field rule: a picture
   * dropped into a question of words is a clue with no text in it, and that is
   * reported as the missing text rather than as anything cleverer.
   */
  it('will not take a clue of another kind', () => {
    const game = makeGame()
    ;(game.rounds.connections[0]!.clues as unknown[])[1] = { dataUrl: 'data:image/png;base64,' }

    const issues = validateGame(game)
    expect(issues.some((issue) => issue.path.startsWith('rounds.connections.0.clues.1'))).toBe(true)
    expect(issues.some((issue) => issue.section === 'connections')).toBe(true)
  })

  it('has to be one of the three the app can draw', () => {
    const game = makeGame()
    ;(game.rounds.sequences[0] as { kind: string }).kind = 'video'
    expect(validateGame(game).some((issue) => issue.section === 'sequences')).toBe(true)
  })
})

/**
 * Schema 1 wrote a `kind` on every clue; schema 2 writes one on the question.
 * Every .oc.json exported before the change still has to open.
 */
describe('importing a game from before questions had a kind', () => {
  /** makeGame(), written back out the way schema 1 wrote it. */
  function asSchema1() {
    const game = structuredClone(makeGame()) as unknown as {
      schemaVersion: number
      rounds: Record<string, Record<string, unknown>[]>
    }
    game.schemaVersion = 1
    for (const round of ['connections', 'sequences']) {
      for (const puzzle of game.rounds[round]!) {
        const kind = puzzle.kind
        delete puzzle.kind
        puzzle.clues = (puzzle.clues as object[]).map((body) => ({ kind, ...body }))
        if (puzzle.fourth) puzzle.fourth = { kind, ...(puzzle.fourth as object) }
      }
    }
    return game
  }

  it('lifts the kind off the clues and onto the question', () => {
    const result = parseGameFile(JSON.stringify(asSchema1()))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.game).toEqual(makeGame())
  })

  /*
   * The one thing schema 1 could express that schema 2 cannot. There is no way
   * to turn a sentence into a photograph, so the odd clue out arrives blank and
   * is reported by name - the same message a clue nobody ever wrote gets.
   */
  it('blanks a clue that was the odd one out, and says which', () => {
    const raw = asSchema1()
    const clues = raw.rounds.connections![0]!.clues as unknown[]
    clues[2] = { kind: 'image', dataUrl: 'data:image/png;base64,xx' }

    const result = parseGameFile(JSON.stringify(raw))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatch(/connections\.0\.clues\.2\.text/)
  })

  it('leaves a current file exactly as it found it', () => {
    const game = makeGame()
    const result = parseGameFile(JSON.stringify(game))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.game).toEqual(game)
  })
})

describe('missing vowels categories', () => {
  it('takes as many categories as the writer cares to add', () => {
    const game = makeGame()
    game.rounds.missingVowels.push(makeVowelsGroup(4), makeVowelsGroup(5))
    expect(validateGame(game)).toEqual([])
  })

  it('holds four as the floor', () => {
    const game = makeGame()
    game.rounds.missingVowels.pop()
    expect(validateGame(game).some((issue) => issue.message === 'issue.minCategories')).toBe(true)
  })

  it('still checks every category it is given', () => {
    const game = makeGame()
    game.rounds.missingVowels.push({ ...makeVowelsGroup(4), category: '' })
    const issues = validateGame(game)
    expect(issues.some((issue) => issue.path === 'rounds.missingVowels.4.category')).toBe(true)
    expect(issues.every((issue) => issue.section === 'missingVowels')).toBe(true)
  })
})

describe('the tiebreak clue', () => {
  it('is required to play', () => {
    const game = makeGame()
    delete game.rounds.tiebreak
    const issues = validateGame(game)
    expect(issues.some((issue) => issue.message === 'issue.tiebreak')).toBe(true)
    expect(issues.every((issue) => issue.section === 'missingVowels')).toBe(true)
  })

  /*
   * The rule is deliberately not in the Zod schema: every .oc.json written
   * before sudden death existed has to keep importing, and land in the editor
   * with one thing to fix rather than being turned away at the door.
   */
  it('does not stop a game written before it from being read', () => {
    const game = makeGame()
    delete game.rounds.tiebreak
    const result = parseGameFile(JSON.stringify(game))
    expect(result.ok).toBe(true)
  })

  it('is reported field by field once it is there', () => {
    const game = makeGame()
    game.rounds.tiebreak = { id: 'tb', category: '', item: { id: 'tbi', answer: '' } }
    const paths = validateGame(game).map((issue) => issue.path)
    expect(paths).toContain('rounds.tiebreak.category')
    expect(paths).toContain('rounds.tiebreak.item.answer')
  })
})

describe('cross-field rules', () => {
  it('catches a clue used in two wall groups', () => {
    const game = makeGame()
    game.rounds.walls[0].groups[1].clues[0] = game.rounds.walls[0].groups[0].clues[0]
    const issues = validateGame(game)
    expect(issues.some((issue) => issue.message === 'issue.wallDuplicate')).toBe(true)
  })

  it('ignores case and surrounding space when comparing wall clues', () => {
    const game = makeGame()
    game.rounds.walls[0].groups[1].clues[0] = `  ${game.rounds.walls[0].groups[0].clues[0].toUpperCase()} `
    expect(validateGame(game).some((issue) => issue.message === 'issue.wallDuplicate')).toBe(true)
  })

  it('catches a hieroglyph used twice in a round', () => {
    const game = makeGame()
    game.rounds.sequences[1]!.glyph = game.rounds.sequences[0]!.glyph
    const issues = validateGame(game)
    expect(issues.some((issue) => issue.message === 'issue.glyphCount')).toBe(true)
  })

  /*
   * These checks matter most while a game is still being written, so they must
   * not wait for the schema to pass first.
   */
  it('still runs on a game that does not yet satisfy the schema', () => {
    const game = createEmptyGame()
    game.rounds.walls[0].groups[0].clues[0] = 'Duplicate'
    game.rounds.walls[0].groups[1].clues[0] = 'Duplicate'

    const issues = validateGame(game)
    expect(issues.some((issue) => issue.message === 'issue.wallDuplicate')).toBe(true)
  })

  it('does not flag the many blank cells of a new game as duplicates', () => {
    const issues = crossFieldIssues(createEmptyGame())
    expect(issues.some((issue) => issue.message === 'issue.wallDuplicate')).toBe(false)
  })

  it('survives junk instead of a game', () => {
    expect(() => crossFieldIssues(null)).not.toThrow()
    expect(() => crossFieldIssues({ rounds: { walls: 'nope' } })).not.toThrow()
    expect(crossFieldIssues(42)).toEqual([])
  })
})

describe('parseGameFile', () => {
  it('rejects text that is not JSON', () => {
    const result = parseGameFile('{oops')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatch(/not valid json/i)
  })

  it('rejects JSON that is not a game', () => {
    const result = parseGameFile('{"hello":"world"}')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatch(/does not look like/i)
  })

  it('explains a file from a newer version of the app', () => {
    const result = parseGameFile('{"schemaVersion":99}')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatch(/newer version/i)
  })

  it('round-trips a game through export and import', () => {
    const game = makeGame()
    const result = parseGameFile(JSON.stringify(game, null, 2))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.game).toEqual(game)
  })
})
