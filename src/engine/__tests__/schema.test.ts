import { describe, expect, it } from 'vitest'
import { crossFieldIssues, validateGame } from '../schema'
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

describe('missing vowels categories', () => {
  it('takes as many categories as the writer cares to add', () => {
    const game = makeGame()
    game.rounds.missingVowels.push(makeVowelsGroup(4), makeVowelsGroup(5))
    expect(validateGame(game)).toEqual([])
  })

  it('holds four as the floor', () => {
    const game = makeGame()
    game.rounds.missingVowels.pop()
    expect(validateGame(game).some((issue) => /at least four/i.test(issue.message))).toBe(true)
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
    expect(issues.some((issue) => /tiebreak clue is required/i.test(issue.message))).toBe(true)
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
    expect(issues.some((issue) => /unsolvable/.test(issue.message))).toBe(true)
  })

  it('ignores case and surrounding space when comparing wall clues', () => {
    const game = makeGame()
    game.rounds.walls[0].groups[1].clues[0] = `  ${game.rounds.walls[0].groups[0].clues[0].toUpperCase()} `
    expect(validateGame(game).some((issue) => /unsolvable/.test(issue.message))).toBe(true)
  })

  it('catches a hieroglyph used twice in a round', () => {
    const game = makeGame()
    game.rounds.sequences[1]!.glyph = game.rounds.sequences[0]!.glyph
    const issues = validateGame(game)
    expect(issues.some((issue) => /exactly once/.test(issue.message))).toBe(true)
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
    expect(issues.some((issue) => /unsolvable/.test(issue.message))).toBe(true)
  })

  it('does not flag the many blank cells of a new game as duplicates', () => {
    const issues = crossFieldIssues(createEmptyGame())
    expect(issues.some((issue) => /unsolvable/.test(issue.message))).toBe(false)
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
