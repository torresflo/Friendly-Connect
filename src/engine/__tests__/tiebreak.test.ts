import { describe, expect, it } from 'vitest'
import { initMatch, matchReducer, matchResult } from '../machine/match'
import { TIEBREAK_POINTS } from '../scoring'
import type { GameFile } from '../schema'
import type { MatchAction, MatchState } from '../machine/types'
import { makeGame } from './fixture'

/**
 * Sudden death: the spare clue that turns a level match into a won one.
 *
 * What is really under test here is that it cannot end any other way. There is
 * no clock to run out, no penalty to settle it by default and no way past the
 * clue - so every path through this file has to arrive at a winner.
 */

const game = makeGame()

function run(state: MatchState, actions: MatchAction[]): MatchState {
  return actions.reduce(matchReducer, state)
}

/** A match at the end of round 4 with the given scores, about to move on. */
function endOfRoundFour(scores: [number, number], file: GameFile = game): MatchState {
  const started = matchReducer(initMatch(file), { type: 'START_MATCH', firstTeam: 0 })
  const scored = run(started, [
    { type: 'ADJUST_SCORE', team: 0, delta: scores[0] },
    { type: 'ADJUST_SCORE', team: 1, delta: scores[1] },
  ])
  // Skipping ahead rather than replaying four rounds; NEXT_ROUND from here is
  // the press that would end the match.
  return { ...scored, phase: 'missingVowels', clueSet: null }
}

describe('reaching sudden death', () => {
  it('holds a level match back from the final scores', () => {
    const state = matchReducer(endOfRoundFour([12, 12]), { type: 'NEXT_ROUND' })
    expect(state.phase).toBe('tiebreak')
    expect(state.tiebreak?.stage).toBe('category')
    // The round it came from is put away, like every other transition.
    expect(state.vowels).toBe(null)
  })

  it('sends a decided match straight to the final scores', () => {
    const state = matchReducer(endOfRoundFour([12, 11]), { type: 'NEXT_ROUND' })
    expect(state.phase).toBe('final')
    expect(state.tiebreak).toBe(null)
  })

  it('lets a tie stand in a game that carries no spare clue', () => {
    const older = makeGame()
    delete older.rounds.tiebreak
    const state = matchReducer(endOfRoundFour([12, 12], older), { type: 'NEXT_ROUND' })
    expect(state.phase).toBe('final')
    expect(matchResult(state).tie).toBe(true)
  })
})

describe('playing the spare clue', () => {
  function opened(): MatchState {
    return matchReducer(endOfRoundFour([12, 12]), { type: 'NEXT_ROUND' })
  }

  it('holds on the category card until the host puts the clue up', () => {
    const state = opened()
    expect(state.tiebreak?.stage).toBe('category')

    const started = matchReducer(state, { type: 'START_CATEGORY' })
    expect(started.tiebreak?.stage).toBe('playing')
  })

  it('has no clock to run out', () => {
    const playing = run(opened(), [{ type: 'START_CATEGORY' }])
    const ticked = run(playing, Array.from({ length: 500 }, () => ({ type: 'TICK' }) as const))
    expect(ticked.tiebreak?.stage).toBe('playing')
    expect(ticked).toEqual(playing)
  })

  it('wins the match on a correct answer', () => {
    const state = run(opened(), [
      { type: 'START_CATEGORY' },
      { type: 'BUZZ', team: 1 },
      { type: 'VOWELS_VERDICT', correct: true },
    ])
    expect(state.tiebreak?.stage).toBe('done')
    expect(state.teams[1].score).toBe(12 + TIEBREAK_POINTS)
    expect(matchResult(state)).toEqual({ winner: 1, tie: false })
  })

  it('hands a miss straight over, and takes nothing for it', () => {
    const state = run(opened(), [
      { type: 'START_CATEGORY' },
      { type: 'BUZZ', team: 0 },
      { type: 'VOWELS_VERDICT', correct: false },
    ])
    // No second buzz, and no penalty: a point off here would settle the match
    // before the other team had said a word.
    expect(state.tiebreak?.stage).toBe('buzzed')
    expect(state.tiebreak?.buzzed).toBe(1)
    expect(state.teams.map((team) => team.score)).toEqual([12, 12])
  })

  it('reopens the clue to both teams when neither takes it', () => {
    let state = run(opened(), [
      { type: 'START_CATEGORY' },
      { type: 'BUZZ', team: 0 },
      { type: 'VOWELS_VERDICT', correct: false },
      { type: 'VOWELS_VERDICT', correct: false },
    ])
    // Still level, so still playing - nobody is out and the buzzers are live.
    expect(state.tiebreak?.stage).toBe('playing')
    expect(state.tiebreak?.lockedOut).toEqual([])
    expect(state.teams.map((team) => team.score)).toEqual([12, 12])

    state = run(state, [{ type: 'BUZZ', team: 0 }, { type: 'VOWELS_VERDICT', correct: true }])
    expect(matchResult(state)).toEqual({ winner: 0, tie: false })
  })

  it('refuses a buzz from a team that has already missed', () => {
    const passed = run(opened(), [
      { type: 'START_CATEGORY' },
      { type: 'BUZZ', team: 0 },
      { type: 'VOWELS_VERDICT', correct: false },
    ])
    // Team 0 is out while team 1 answers, so their buzz changes nothing.
    expect(matchReducer(passed, { type: 'BUZZ', team: 0 })).toEqual(passed)
  })

  it('takes no verdict before a team is on the hook', () => {
    const playing = run(opened(), [{ type: 'START_CATEGORY' }])
    expect(matchReducer(playing, { type: 'VOWELS_VERDICT', correct: true })).toEqual(playing)
  })
})

describe('leaving sudden death', () => {
  it('goes to the final scores, and never to a second tiebreak', () => {
    const won = run(matchReducer(endOfRoundFour([12, 12]), { type: 'NEXT_ROUND' }), [
      { type: 'START_CATEGORY' },
      { type: 'BUZZ', team: 0 },
      { type: 'VOWELS_VERDICT', correct: true },
    ])

    const final = matchReducer(won, { type: 'NEXT_ROUND' })
    expect(final.phase).toBe('final')
    expect(final.tiebreak).toBe(null)
  })

  it('ends even if the host has levelled the scores again by hand', () => {
    // The score steppers can put a match back to level at any point. One spare
    // clue is all there is, so the match ends rather than looping.
    const won = run(matchReducer(endOfRoundFour([12, 12]), { type: 'NEXT_ROUND' }), [
      { type: 'START_CATEGORY' },
      { type: 'BUZZ', team: 0 },
      { type: 'VOWELS_VERDICT', correct: true },
      { type: 'ADJUST_SCORE', team: 1, delta: TIEBREAK_POINTS },
    ])
    expect(matchResult(won).tie).toBe(true)
    expect(matchReducer(won, { type: 'NEXT_ROUND' }).phase).toBe('final')
  })
})
