import { describe, expect, it } from 'vitest'
import { initMatch, matchReducer, matchResult } from '../machine/match'
import type { MatchAction, MatchState } from '../machine/types'
import { GLYPH_IDS } from '../glyphs'
import { BONUS_POINTS, CLUE_SET_SECONDS } from '../scoring'
import { groupTileIds, makeGame, makeVowelsGroup } from './fixture'

const game = makeGame()

function run(state: MatchState, actions: MatchAction[]): MatchState {
  return actions.reduce(matchReducer, state)
}

function start(): MatchState {
  return matchReducer(initMatch(game), { type: 'START_MATCH', firstTeam: 0 })
}

/** Shows each of the wall's four connections in turn and marks it right. */
function nameEveryConnection(state: MatchState): MatchState {
  let next = state
  for (let i = 0; i < 4; i++) {
    next = run(next, [
      { type: 'REVEAL_CONNECTION' },
      { type: 'NAME_VERDICT', correct: true },
    ])
  }
  return next
}

describe('match setup', () => {
  it('starts in setup with both teams on zero', () => {
    const state = initMatch(game)
    expect(state.phase).toBe('setup')
    expect(state.teams.map((team) => team.score)).toEqual([0, 0])
  })

  it('opens on Connections with the chosen team picking', () => {
    const state = matchReducer(initMatch(game), { type: 'START_MATCH', firstTeam: 1 })
    expect(state.phase).toBe('connections')
    expect(state.clueSet?.activeTeam).toBe(1)
    expect(state.clueSet?.stage.kind).toBe('picking')
  })
})

describe('clue-set scoring', () => {
  it('awards 5 points for an answer after one clue', () => {
    const state = run(start(), [
      { type: 'PICK_GLYPH', glyph: 'lion' },
      { type: 'REVEAL_NEXT' },
      { type: 'BUZZ', team: 0 },
      { type: 'CORRECT' },
    ])
    expect(state.teams[0].score).toBe(5)
    expect(state.teams[1].score).toBe(0)
  })

  it('awards 1 point for an answer after all four clues', () => {
    const state = run(start(), [
      { type: 'PICK_GLYPH', glyph: 'lion' },
      { type: 'REVEAL_NEXT' },
      { type: 'REVEAL_NEXT' },
      { type: 'REVEAL_NEXT' },
      { type: 'REVEAL_NEXT' },
      { type: 'BUZZ', team: 0 },
      { type: 'CORRECT' },
    ])
    expect(state.teams[0].score).toBe(1)
  })

  it('gives the opposition a bonus point when the active team fails', () => {
    const state = run(start(), [
      { type: 'PICK_GLYPH', glyph: 'lion' },
      { type: 'REVEAL_NEXT' },
      { type: 'REVEAL_NEXT' },
      { type: 'BUZZ', team: 0 },
      { type: 'WRONG' },
      { type: 'CORRECT' },
    ])
    expect(state.teams[0].score).toBe(0)
    expect(state.teams[1].score).toBe(1)
  })

  it('scores nothing when both teams miss', () => {
    const state = run(start(), [
      { type: 'PICK_GLYPH', glyph: 'lion' },
      { type: 'REVEAL_NEXT' },
      { type: 'WRONG' },
      { type: 'WRONG' },
    ])
    expect(state.teams.map((team) => team.score)).toEqual([0, 0])
    expect(state.clueSet?.stage.kind).toBe('answer')
  })

  it('alternates the picking team between questions', () => {
    const state = run(start(), [
      { type: 'PICK_GLYPH', glyph: 'lion' },
      { type: 'REVEAL_NEXT' },
      { type: 'BUZZ', team: 0 },
      { type: 'CORRECT' },
      { type: 'NEXT_QUESTION' },
    ])
    expect(state.clueSet?.activeTeam).toBe(1)
  })

  it('will not let a hieroglyph be picked twice', () => {
    const state = run(start(), [
      { type: 'PICK_GLYPH', glyph: 'lion' },
      { type: 'REVEAL_NEXT' },
      { type: 'BUZZ', team: 0 },
      { type: 'CORRECT' },
      { type: 'NEXT_QUESTION' },
      { type: 'PICK_GLYPH', glyph: 'lion' },
    ])
    expect(state.clueSet?.stage.kind).toBe('picking')
    expect(state.clueSet?.taken).toEqual(['lion'])
  })
})

describe('the clue-set buzz', () => {
  function buzzedOnTwo(): MatchState {
    return run(start(), [
      { type: 'PICK_GLYPH', glyph: 'lion' },
      { type: 'REVEAL_NEXT' },
      { type: 'REVEAL_NEXT' },
      { type: 'BUZZ', team: 0 },
    ])
  }

  it('stops the clock and holds the question at the clues that were up', () => {
    const state = buzzedOnTwo()
    expect(state.clueSet?.stage).toMatchObject({ kind: 'buzzed', revealed: 2, team: 0 })
    expect(state.clueSet?.running).toBe(false)
  })

  it('gives no points until someone has buzzed', () => {
    const state = run(start(), [
      { type: 'PICK_GLYPH', glyph: 'lion' },
      { type: 'REVEAL_NEXT' },
      { type: 'CORRECT' },
    ])
    expect(state.teams.map((team) => team.score)).toEqual([0, 0])
    expect(state.clueSet?.stage.kind).toBe('revealing')
  })

  it('ignores a buzz from the team whose question it is not', () => {
    const state = run(start(), [
      { type: 'PICK_GLYPH', glyph: 'lion' },
      { type: 'REVEAL_NEXT' },
      { type: 'BUZZ', team: 1 },
    ])
    expect(state.clueSet?.stage.kind).toBe('revealing')
  })

  it('ignores a buzz before any clue is on the board', () => {
    const state = run(start(), [{ type: 'PICK_GLYPH', glyph: 'lion' }, { type: 'BUZZ', team: 0 }])
    expect(state.clueSet?.stage).toMatchObject({ kind: 'revealing', revealed: 0 })
  })

  it('will not let more clues be revealed once the buzz has landed', () => {
    const state = matchReducer(buzzedOnTwo(), { type: 'REVEAL_NEXT' })
    expect(state.clueSet?.stage).toMatchObject({ kind: 'buzzed', revealed: 2 })
  })

  it('pays the value frozen at the buzz, not the full board', () => {
    const state = matchReducer(buzzedOnTwo(), { type: 'CORRECT' })
    expect(state.teams[0].score).toBe(3)
  })

  it('puts every clue up for the opposition when the buzz is wrong', () => {
    const state = matchReducer(buzzedOnTwo(), { type: 'WRONG' })
    expect(state.clueSet?.stage).toMatchObject({ kind: 'bonus', revealed: 4 })
  })

  it('gives the active team no second buzz after a wrong one', () => {
    const state = run(buzzedOnTwo(), [{ type: 'WRONG' }, { type: 'BUZZ', team: 0 }])
    expect(state.clueSet?.stage.kind).toBe('bonus')
  })

  it('puts every clue up when the active team passes without buzzing', () => {
    const state = run(start(), [
      { type: 'PICK_GLYPH', glyph: 'lion' },
      { type: 'REVEAL_NEXT' },
      { type: 'WRONG' },
    ])
    expect(state.clueSet?.stage).toMatchObject({ kind: 'bonus', revealed: 4 })
  })
})

describe('the clue-set clock', () => {
  it('does not run until the first clue is revealed', () => {
    let state = run(start(), [{ type: 'PICK_GLYPH', glyph: 'lion' }])
    expect(state.clueSet?.running).toBe(false)
    state = matchReducer(state, { type: 'TICK' })
    expect(state.clueSet?.secondsLeft).toBe(CLUE_SET_SECONDS)
  })

  it('runs down and stops at zero', () => {
    let state = run(start(), [
      { type: 'PICK_GLYPH', glyph: 'lion' },
      { type: 'REVEAL_NEXT' },
    ])
    for (let i = 0; i < CLUE_SET_SECONDS + 5; i++) {
      state = matchReducer(state, { type: 'TICK' })
    }
    expect(state.clueSet?.secondsLeft).toBe(0)
    expect(state.clueSet?.running).toBe(false)
  })

  it('refuses a buzz once the time is gone', () => {
    // The clock ends the team's chance at the question. All that is left is
    // the host putting the board up and handing it to the opposition.
    let state = run(start(), [
      { type: 'PICK_GLYPH', glyph: 'lion' },
      { type: 'REVEAL_NEXT' },
      { type: 'REVEAL_NEXT' },
    ])
    for (let i = 0; i < CLUE_SET_SECONDS; i++) state = matchReducer(state, { type: 'TICK' })

    state = run(state, [{ type: 'BUZZ', team: 0 }, { type: 'CORRECT' }])
    expect(state.clueSet?.stage).toMatchObject({ kind: 'revealing', revealed: 2 })
    expect(state.teams[0].score).toBe(0)

    // The way on is the pass, which is worth a bonus point to the other team.
    state = run(state, [{ type: 'WRONG' }, { type: 'CORRECT' }])
    expect(state.teams[1].score).toBe(BONUS_POINTS)
  })
})

describe('round transitions', () => {
  /** Plays all six puzzles of the current clue-set round, all answered wrong. */
  function playOutClueSet(state: MatchState): MatchState {
    for (const glyph of GLYPH_IDS) {
      state = run(state, [
        { type: 'PICK_GLYPH', glyph },
        { type: 'REVEAL_NEXT' },
        { type: 'WRONG' },
        { type: 'WRONG' },
        { type: 'NEXT_QUESTION' },
      ])
    }
    return state
  }

  it('moves to Sequences once all six Connections are played', () => {
    const state = playOutClueSet(start())
    expect(state.phase).toBe('sequences')
    expect(state.clueSet?.round).toBe('sequences')
    expect(state.clueSet?.taken).toEqual([])
  })

  it('hands the first Sequences pick to the other team', () => {
    const state = playOutClueSet(start())
    expect(state.clueSet?.activeTeam).toBe(1)
  })

  it('moves on to the wall after Sequences, with a wall still to pick', () => {
    const state = playOutClueSet(playOutClueSet(start()))
    expect(state.phase).toBe('wall')
    expect(state.wall?.team).toBe(0)
    expect(state.wall?.stage).toBe('picking')
    expect(state.wall?.taken).toEqual([])
  })

  it('plays the second wall before moving to Missing Vowels', () => {
    let state = playOutClueSet(playOutClueSet(start()))
    state = matchReducer(state, { type: 'PICK_WALL', glyph: 'water' })
    state = matchReducer(state, { type: 'NEXT_WALL' })
    expect(state.phase).toBe('wall')
    expect(state.wall?.team).toBe(1)
    // Whatever the first team took is off the board for the second.
    expect(state.wall?.taken).toEqual(['water'])

    state = matchReducer(state, { type: 'NEXT_WALL' })
    expect(state.phase).toBe('missingVowels')
    expect(state.vowels?.stage).toBe('category')
  })
})

describe('missing vowels', () => {
  function atVowels(): MatchState {
    let state = start()
    // Skip ahead rather than replaying three rounds.
    state = { ...state, phase: 'wall', clueSet: null }
    state = matchReducer(state, { type: 'NEXT_ROUND' })
    return state
  }

  it('holds on the category card until the host starts it', () => {
    const state = atVowels()
    expect(state.vowels?.stage).toBe('category')
    expect(state.vowels?.running).toBe(false)
    const started = matchReducer(state, { type: 'START_CATEGORY' })
    expect(started.vowels?.stage).toBe('playing')
    expect(started.vowels?.running).toBe(true)
  })

  it('scores a point for a correct buzz without stopping the clock', () => {
    let state = run(atVowels(), [{ type: 'START_CATEGORY' }, { type: 'BUZZ', team: 1 }])
    expect(state.vowels?.running).toBe(true)
    expect(state.vowels?.buzzed).toBe(1)

    state = matchReducer(state, { type: 'VOWELS_VERDICT', correct: true })
    expect(state.teams[1].score).toBe(1)
    expect(state.vowels?.stage).toBe('revealed')
    expect(state.vowels?.running).toBe(true)
  })

  it('deducts a point for a wrong buzz and hands the clue straight over', () => {
    let state = run(atVowels(), [
      { type: 'START_CATEGORY' },
      { type: 'BUZZ', team: 0 },
      { type: 'VOWELS_VERDICT', correct: false },
    ])
    expect(state.teams[0].score).toBe(-1)
    expect(state.vowels?.lockedOut).toEqual([0])
    // No second buzz: team B is already on the hook.
    expect(state.vowels?.stage).toBe('buzzed')
    expect(state.vowels?.buzzed).toBe(1)
    expect(state.vowels?.running).toBe(true)

    state = matchReducer(state, { type: 'VOWELS_VERDICT', correct: true })
    expect(state.teams[1].score).toBe(1)
    expect(state.vowels?.stage).toBe('revealed')
  })

  it('reveals the answer once both teams have missed', () => {
    const state = run(atVowels(), [
      { type: 'START_CATEGORY' },
      { type: 'BUZZ', team: 0 },
      { type: 'VOWELS_VERDICT', correct: false },
      { type: 'VOWELS_VERDICT', correct: false },
    ])
    expect(state.vowels?.stage).toBe('revealed')
    expect(state.vowels?.buzzed).toBe(null)
    expect(state.teams.map((team) => team.score)).toEqual([-1, -1])
  })

  it('shows the answer before moving on from a skipped clue', () => {
    let state = run(atVowels(), [{ type: 'START_CATEGORY' }, { type: 'NEXT_CLUE' }])
    expect(state.vowels?.stage).toBe('revealed')
    expect(state.vowels?.itemIndex).toBe(0)

    state = matchReducer(state, { type: 'NEXT_CLUE' })
    expect(state.vowels?.stage).toBe('playing')
    expect(state.vowels?.itemIndex).toBe(1)
  })

  it('keeps the clock running across a new category card', () => {
    let state = run(atVowels(), [{ type: 'START_CATEGORY' }])
    // Each clue takes two presses now: reveal the answer, then move on.
    for (let i = 0; i < 8; i++) state = matchReducer(state, { type: 'NEXT_CLUE' })
    expect(state.vowels?.groupIndex).toBe(1)
    expect(state.vowels?.itemIndex).toBe(0)
    expect(state.vowels?.stage).toBe('category')
    expect(state.vowels?.running).toBe(true)

    const before = state.vowels!.secondsLeft
    state = matchReducer(state, { type: 'TICK' })
    expect(state.vowels?.secondsLeft).toBe(before - 1)
  })

  it('never stops the clock, whatever the host does', () => {
    let state = run(atVowels(), [{ type: 'START_CATEGORY' }])
    const total = state.settings.missingVowelsSeconds

    // A buzz, a miss, a pass, a verdict and a reveal - one second each.
    const beats: MatchAction[] = [
      { type: 'BUZZ', team: 0 },
      { type: 'VOWELS_VERDICT', correct: false },
      { type: 'VOWELS_VERDICT', correct: false },
      { type: 'NEXT_CLUE' },
    ]
    for (const beat of beats) {
      state = run(state, [beat, { type: 'TICK' }])
      expect(state.vowels?.running).toBe(true)
    }
    expect(state.vowels?.secondsLeft).toBe(total - beats.length)
  })

  it('plays every category a game carries, not just four', () => {
    const longer = makeGame()
    longer.rounds.missingVowels.push(makeVowelsGroup(4))
    let state = matchReducer(initMatch(longer), { type: 'START_MATCH', firstTeam: 0 })
    state = matchReducer({ ...state, phase: 'wall', clueSet: null }, { type: 'NEXT_ROUND' })

    // Two presses a clue, a fifth category card in the middle - and the round
    // is not over where a four-category one would have ended.
    state = matchReducer(state, { type: 'START_CATEGORY' })
    for (let i = 0; i < 32; i++) {
      state = matchReducer(state, { type: 'NEXT_CLUE' })
      if (state.vowels?.stage === 'category') {
        state = matchReducer(state, { type: 'START_CATEGORY' })
      }
    }
    expect(state.vowels?.groupIndex).toBe(4)
    expect(state.vowels?.stage).not.toBe('done')

    for (let i = 0; i < 8; i++) state = matchReducer(state, { type: 'NEXT_CLUE' })
    expect(state.vowels?.stage).toBe('done')
    expect(state.vowels?.timedOut).toBe(false)
  })

  it('ends the round when the clock expires', () => {
    let state = run(atVowels(), [{ type: 'START_CATEGORY' }])
    for (let i = 0; i < state.settings.missingVowelsSeconds; i++) {
      state = matchReducer(state, { type: 'TICK' })
    }
    expect(state.vowels?.stage).toBe('done')
    expect(state.vowels?.timedOut).toBe(true)
  })
})

describe('a full match', () => {
  it('runs from kickoff to the final screen with the right scores', () => {
    let state = start()

    // Connections: team 0 nails every question it picks on the first clue,
    // team 1 always fails and hands team 0 the bonus. 3 x 5 + 3 x 1 = 18.
    for (const [index, glyph] of GLYPH_IDS.entries()) {
      const activeTeamIsZero = index % 2 === 0
      state = run(state, [{ type: 'PICK_GLYPH', glyph }, { type: 'REVEAL_NEXT' }])
      state = activeTeamIsZero
        ? run(state, [{ type: 'BUZZ', team: 0 }, { type: 'CORRECT' }])
        : run(state, [{ type: 'WRONG' }, { type: 'CORRECT' }])
      state = matchReducer(state, { type: 'NEXT_QUESTION' })
    }
    expect(state.phase).toBe('sequences')
    expect(state.teams[0].score).toBe(18)
    expect(state.teams[1].score).toBe(0)

    // Sequences: team 1 picks first and gets everything after two clues (3),
    // team 0 gets nothing. 3 x 3 = 9.
    for (const [index, glyph] of GLYPH_IDS.entries()) {
      const activeTeamIsOne = index % 2 === 0
      state = run(state, [
        { type: 'PICK_GLYPH', glyph },
        { type: 'REVEAL_NEXT' },
        { type: 'REVEAL_NEXT' },
      ])
      state = activeTeamIsOne
        ? run(state, [{ type: 'BUZZ', team: 1 }, { type: 'CORRECT' }])
        : run(state, [{ type: 'WRONG' }, { type: 'WRONG' }])
      state = matchReducer(state, { type: 'NEXT_QUESTION' })
    }
    expect(state.phase).toBe('wall')
    expect(state.teams[1].score).toBe(9)

    // Wall: team 0 takes the Lion and solves it perfectly (10), team 1 gets
    // the Water, solves nothing, but names every connection (4).
    state = matchReducer(state, { type: 'PICK_WALL', glyph: 'lion' })
    state = matchReducer(state, { type: 'REVEAL_WALL' })
    for (let group = 0; group < 3; group++) {
      for (const tileId of groupTileIds(game, 0, group)) {
        state = matchReducer(state, { type: 'SELECT_TILE', tileId })
      }
    }
    state = nameEveryConnection(state)
    expect(state.wall?.awarded).toBe(10)
    expect(state.teams[0].score).toBe(28)

    state = matchReducer(state, { type: 'NEXT_WALL' })
    state = matchReducer(state, { type: 'PICK_WALL', glyph: 'water' })
    // Nobody touches this wall - it goes up, and the clock runs out on it.
    state = matchReducer(state, { type: 'REVEAL_WALL' })
    for (let i = 0; i < state.settings.wallSeconds; i++) {
      state = matchReducer(state, { type: 'TICK' })
    }
    // Out of time, so the wall comes out before the connections are asked for.
    expect(state.wall?.stage).toBe('failed')
    state = run(state, [{ type: 'SHOW_WALL_SOLUTION' }, { type: 'BEGIN_NAMING' }])
    state = nameEveryConnection(state)
    expect(state.wall?.awarded).toBe(4)
    expect(state.teams[1].score).toBe(13)

    state = matchReducer(state, { type: 'NEXT_WALL' })
    expect(state.phase).toBe('missingVowels')

    // Missing Vowels: team 1 takes all sixteen. 28 - 13+16 = 29.
    state = matchReducer(state, { type: 'START_CATEGORY' })
    for (let i = 0; i < 16; i++) {
      state = run(state, [
        { type: 'BUZZ', team: 1 },
        { type: 'VOWELS_VERDICT', correct: true },
        { type: 'NEXT_CLUE' },
      ])
      if (state.vowels?.stage === 'category') {
        state = matchReducer(state, { type: 'START_CATEGORY' })
      }
    }
    expect(state.vowels?.stage).toBe('done')
    expect(state.teams[0].score).toBe(28)
    expect(state.teams[1].score).toBe(29)

    state = matchReducer(state, { type: 'NEXT_ROUND' })
    expect(state.phase).toBe('final')
    expect(matchResult(state)).toEqual({ winner: 1, tie: false })
  })

  it('reports a tie when the scores are level', () => {
    const state = run(initMatch(game), [
      { type: 'ADJUST_SCORE', team: 0, delta: 7 },
      { type: 'ADJUST_SCORE', team: 1, delta: 7 },
    ])
    expect(matchResult(state)).toEqual({ winner: null, tie: true })
  })
})

describe('test mode', () => {
  it('is off to begin with, and GO_TO_ROUND does nothing while it is', () => {
    const state = initMatch(game)
    expect(state.testMode).toBe(false)
    expect(matchReducer(state, { type: 'GO_TO_ROUND', round: 'wall' }).phase).toBe('setup')
  })

  it('opens any round straight from setup', () => {
    const state = matchReducer(initMatch(game), { type: 'SET_TEST_MODE', enabled: true })

    const vowels = matchReducer(state, { type: 'GO_TO_ROUND', round: 'missingVowels' })
    expect(vowels.phase).toBe('missingVowels')
    expect(vowels.vowels?.groupIndex).toBe(0)

    const wall = matchReducer(state, { type: 'GO_TO_ROUND', round: 'wall' })
    expect(wall.phase).toBe('wall')
    expect(wall.wall?.team).toBe(0)

    const sequences = matchReducer(state, { type: 'GO_TO_ROUND', round: 'sequences', firstTeam: 1 })
    expect(sequences.phase).toBe('sequences')
    expect(sequences.clueSet?.activeTeam).toBe(1)
  })

  it("opens the second team's wall directly, and finishing it moves on", () => {
    let state = matchReducer(initMatch(game), { type: 'SET_TEST_MODE', enabled: true })
    state = matchReducer(state, { type: 'GO_TO_ROUND', round: 'wall', firstTeam: 1 })
    expect(state.wall?.team).toBe(1)

    state = matchReducer(state, { type: 'NEXT_WALL' })
    expect(state.phase).toBe('missingVowels')
  })

  it('leaves scores and the rules alone', () => {
    let state = run(start(), [
      { type: 'PICK_GLYPH', glyph: 'lion' },
      { type: 'REVEAL_NEXT' },
      { type: 'BUZZ', team: 0 },
      { type: 'CORRECT' },
    ])
    const scored = state.teams[0].score

    state = matchReducer(state, { type: 'SET_TEST_MODE', enabled: true })
    state = matchReducer(state, { type: 'GO_TO_ROUND', round: 'wall' })
    expect(state.teams[0].score).toBe(scored)
    expect(state.settings.wallSeconds).toBe(state.wall?.secondsLeft)
  })
})
