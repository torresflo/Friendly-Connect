import { describe, expect, it } from 'vitest'
import { initMatch, matchReducer, matchResult } from '../machine/match'
import { TIEBREAK_CORRECT, TIEBREAK_INCORRECT } from '../scoring'
import type { GameFile } from '../schema'
import type { MatchAction, MatchState } from '../machine/types'
import { makeGame } from './fixture'

/**
 * Sudden death: the spare clue that turns a level match into a won one.
 *
 * What is really under test here is that it cannot end any other way. There is
 * no clock to run out and no way past the clue, and the first buzz settles it
 * whichever way the verdict goes - so every path through this file has to
 * arrive at a winner.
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
    expect(state.teams[1].score).toBe(12 + TIEBREAK_CORRECT)
    expect(matchResult(state)).toEqual({ winner: 1, tie: false })
  })

  it('gives the match to the other team on a wrong answer', () => {
    const state = run(opened(), [
      { type: 'START_CATEGORY' },
      { type: 'BUZZ', team: 0 },
      { type: 'VOWELS_VERDICT', correct: false },
    ])
    // The penalty is the whole mechanism: level scores, minus one, and the
    // team that stayed quiet is a point clear. There is no pass and no second
    // buzz - the round is over the moment the verdict lands.
    expect(state.tiebreak?.stage).toBe('done')
    expect(state.teams.map((team) => team.score)).toEqual([12 + TIEBREAK_INCORRECT, 12])
    expect(matchResult(state)).toEqual({ winner: 1, tie: false })
  })

  it('produces a winner whichever team buzzes and whatever they say', () => {
    for (const team of [0, 1] as const) {
      for (const correct of [true, false]) {
        const state = run(opened(), [
          { type: 'START_CATEGORY' },
          { type: 'BUZZ', team },
          { type: 'VOWELS_VERDICT', correct },
        ])
        const { winner, tie } = matchResult(state)
        expect(tie, `team ${team} answering ${correct} left it level`).toBe(false)
        expect(winner).toBe(correct ? team : team === 0 ? 1 : 0)
      }
    }
  })

  it('takes no second buzz once the clue has been answered', () => {
    const done = run(opened(), [
      { type: 'START_CATEGORY' },
      { type: 'BUZZ', team: 0 },
      { type: 'VOWELS_VERDICT', correct: false },
    ])
    expect(matchReducer(done, { type: 'BUZZ', team: 1 })).toEqual(done)
    expect(matchReducer(done, { type: 'VOWELS_VERDICT', correct: true })).toEqual(done)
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
      { type: 'ADJUST_SCORE', team: 1, delta: TIEBREAK_CORRECT },
    ])
    expect(matchResult(won).tie).toBe(true)
    expect(matchReducer(won, { type: 'NEXT_ROUND' }).phase).toBe('final')
  })
})
