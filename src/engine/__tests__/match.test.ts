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

/**
 * A match on the first question of Connections. Two actions, not one: starting
 * a match puts the round's title card up, and the round itself opens when the
 * host has finished reading it out.
 */
function start(): MatchState {
  return run(initMatch(game), [
    { type: 'START_MATCH', firstTeam: 0 },
    { type: 'NEXT_ROUND' },
  ])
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
    const state = run(initMatch(game), [
      { type: 'START_MATCH', firstTeam: 1 },
      { type: 'NEXT_ROUND' }, // past the round's title card
    ])
    expect(state.phase).toBe('connections')
    expect(state.clueSet?.activeTeam).toBe(1)
    expect(state.clueSet?.stage.kind).toBe('picking')
  })
})

describe('the emergency pause', () => {
  const revealing = () =>
    run(start(), [{ type: 'PICK_GLYPH', glyph: 'lion' }, { type: 'REVEAL_NEXT' }, { type: 'TICK' }])
  const solving = () =>
    run(start(), [
      { type: 'SET_TEST_MODE', enabled: true },
      { type: 'GO_TO_ROUND', round: 'wall' },
      { type: 'PICK_WALL', glyph: 'lion' },
      { type: 'REVEAL_WALL' },
    ])
  const vowels = () =>
    run(start(), [
      { type: 'SET_TEST_MODE', enabled: true },
      { type: 'GO_TO_ROUND', round: 'missingVowels' },
      { type: 'START_CATEGORY' },
    ])

  for (const [name, live] of [
    ['a question', revealing],
    ['the wall', solving],
    ['Missing Vowels', vowels],
  ] as const) {
    it(`holds ${name} as it was, and gives it back`, () => {
      const before = live()
      const paused = matchReducer(before, { type: 'SET_PAUSED', paused: true })
      expect(paused).toEqual({ ...before, paused: true })

      const tileId = before.wall?.tiles[0]?.id ?? 'none'
      const held = run(paused, [
        { type: 'TICK' },
        { type: 'REVEAL_NEXT' },
        { type: 'BUZZ', team: 0 },
        { type: 'WRONG' },
        { type: 'SELECT_TILE', tileId },
        { type: 'NEXT_CLUE' },
        { type: 'NEXT_ROUND' },
      ])
      expect(held).toEqual(paused)

      const resumed = matchReducer(held, { type: 'SET_PAUSED', paused: false })
      expect(resumed).toEqual(before)
      expect(matchReducer(resumed, { type: 'TICK' })).not.toEqual(before)
    })
  }

  it('has nothing to pause while no clock is on', () => {
    const picked = run(start(), [{ type: 'PICK_GLYPH', glyph: 'lion' }])
    const buzzed = run(revealing(), [{ type: 'BUZZ', team: 0 }])
    for (const state of [initMatch(game), start(), picked, buzzed]) {
      expect(matchReducer(state, { type: 'SET_PAUSED', paused: true }).paused).toBe(false)
    }
  })

  it('still lets the host correct a score', () => {
    const state = run(revealing(), [
      { type: 'SET_PAUSED', paused: true },
      { type: 'ADJUST_SCORE', team: 1, delta: 1 },
    ])
    expect(state.teams[1].score).toBe(1)
    expect(state.paused).toBe(true)
  })

  it('does not follow the host into another round', () => {
    const state = run(solving(), [
      { type: 'SET_PAUSED', paused: true },
      { type: 'GO_TO_ROUND', round: 'missingVowels' },
    ])
    expect(state.phase).toBe('missingVowels')
    expect(state.paused).toBe(false)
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

/**
 * Which clue the room is listening to. The engine does not know a question's
 * kind - a words question moves this exactly the same way and nothing reads it
 * - so every assertion here is about the *live clue*, not about sound.
 */
describe('the live clue', () => {
  /**
   * On the pass, with the whole board up and nothing left to reveal, after the
   * active team saw `heard` of the clues.
   */
  function passed(heard = 2): MatchState {
    const reveals: MatchAction[] = Array.from({ length: heard }, () => ({
      type: 'REVEAL_NEXT',
    }))
    return run(start(), [{ type: 'PICK_GLYPH', glyph: 'lion' }, ...reveals, { type: 'WRONG' }])
  }

  /** The same question with the answer up: the bonus taken, the board full. */
  function answered(heard = 2): MatchState {
    return run(passed(heard), [{ type: 'CORRECT' }])
  }

  /** A Sequences question, which carries a fourth card nobody ever reveals. */
  function sequenceQuestion(): MatchState {
    return run(start(), [
      { type: 'SET_TEST_MODE', enabled: true },
      { type: 'GO_TO_ROUND', round: 'sequences', firstTeam: 0 },
      { type: 'PICK_GLYPH', glyph: 'lion' },
    ])
  }

  /** The live clue without its press count, which most of these do not care about. */
  function heard(state: MatchState): { index: number; playing: boolean } | null {
    const audio = state.clueSet?.audio
    return audio ? { index: audio.index, playing: audio.playing } : null
  }

  it('has none before the first clue is revealed', () => {
    const state = run(start(), [{ type: 'PICK_GLYPH', glyph: 'lion' }])
    expect(state.clueSet?.audio).toBeNull()
  })

  it('follows the newest clue, one at a time', () => {
    let state = run(start(), [{ type: 'PICK_GLYPH', glyph: 'lion' }, { type: 'REVEAL_NEXT' }])
    expect(heard(state)).toEqual({ index: 0, playing: true })
    state = matchReducer(state, { type: 'REVEAL_NEXT' })
    expect(heard(state)).toEqual({ index: 1, playing: true })
  })

  /*
   * The clock ends the team's chance at the question, and a clue still playing
   * after it is playing to a team that can no longer buzz. The cursor stays
   * put: the room heard that clue, so the pass still may not replay it.
   */
  it('goes quiet when the clock runs out', () => {
    let state = run(start(), [
      { type: 'PICK_GLYPH', glyph: 'lion' },
      { type: 'REVEAL_NEXT' },
      { type: 'REVEAL_NEXT' },
    ])
    for (let i = 0; i < CLUE_SET_SECONDS - 1; i++) {
      state = matchReducer(state, { type: 'TICK' })
      expect(heard(state)).toEqual({ index: 1, playing: true })
    }
    state = matchReducer(state, { type: 'TICK' })
    expect(state.clueSet?.secondsLeft).toBe(0)
    expect(heard(state)).toEqual({ index: 1, playing: false })

    // ...and the pass picks up from there, exactly as it would have done.
    const passedOn = matchReducer(state, { type: 'WRONG' })
    expect(heard(passedOn)).toEqual({ index: 1, playing: false })
    expect(heard(matchReducer(passedOn, { type: 'PLAY_CLUE_AUDIO', index: 1 }))).toEqual({
      index: 1,
      playing: false,
    })
  })

  it('goes quiet on the buzz', () => {
    const state = run(start(), [
      { type: 'PICK_GLYPH', glyph: 'lion' },
      { type: 'REVEAL_NEXT' },
      { type: 'BUZZ', team: 0 },
    ])
    expect(state.clueSet?.audio).toBeNull()
  })

  /*
   * The pass picks up where the active team left off. The opposition was in
   * the room for the clues that have already been played, so what the replay
   * is for is the clues the board is about to show for the first time.
   */
  it('starts the pass at the first clue nobody has heard', () => {
    const state = passed(2)
    expect(heard(state)).toEqual({ index: 1, playing: false })
    expect(heard(matchReducer(state, { type: 'PLAY_CLUE_AUDIO', index: 2 }))).toEqual({
      index: 2,
      playing: true,
    })
  })

  it('walks the rest of the clues in order, and stops at the last', () => {
    let state = passed(1)
    for (const index of [1, 2, 3]) {
      state = matchReducer(state, { type: 'PLAY_CLUE_AUDIO', index })
      expect(heard(state)).toEqual({ index, playing: true })
    }
    // Connections has four clues and there is no fifth to play.
    expect(heard(matchReducer(state, { type: 'PLAY_CLUE_AUDIO', index: 4 }))).toEqual({
      index: 3,
      playing: true,
    })
  })

  it('will not play the pass a clue the room has already heard', () => {
    const state = passed(2)
    // Clues 1 and 2 were played to the room while the question was live.
    for (const index of [0, 1]) {
      expect(heard(matchReducer(state, { type: 'PLAY_CLUE_AUDIO', index }))).toEqual({
        index: 1,
        playing: false,
      })
    }
  })

  it('offers nothing to replay when the team heard the whole board', () => {
    const state = passed(4)
    expect(heard(state)).toEqual({ index: 3, playing: false })
    expect(heard(matchReducer(state, { type: 'PLAY_CLUE_AUDIO', index: 3 }))).toEqual({
      index: 3,
      playing: false,
    })
  })

  it('cannot be played on its own while the clues are still being revealed', () => {
    const state = run(start(), [{ type: 'PICK_GLYPH', glyph: 'lion' }, { type: 'REVEAL_NEXT' }])
    // Revealing is how a clue is heard up to the buzz; there is nothing else.
    expect(heard(matchReducer(state, { type: 'PLAY_CLUE_AUDIO', index: 3 }))).toEqual({
      index: 0,
      playing: true,
    })
  })

  it('goes quiet with the answer and stays quiet into the next question', () => {
    let state = run(passed(1), [{ type: 'PLAY_CLUE_AUDIO', index: 1 }, { type: 'CORRECT' }])
    expect(state.clueSet?.audio).toBeNull()
    state = matchReducer(state, { type: 'NEXT_QUESTION' })
    expect(state.clueSet?.audio).toBeNull()
  })

  /*
   * Once the answer is up the board is finished and the room knows what the
   * connection was, so there is nothing left to protect: any card, any order,
   * as many times as the host wants to play it.
   */
  it('plays any clue, in any order, once the answer is up', () => {
    let state = answered(1)
    for (const index of [3, 0, 2]) {
      state = matchReducer(state, { type: 'PLAY_CLUE_AUDIO', index })
      expect(heard(state)).toEqual({ index, playing: true })
    }
    expect(heard(matchReducer(state, { type: 'PLAY_CLUE_AUDIO', index: 4 }))).toEqual({
      index: 2,
      playing: true,
    })
  })

  /*
   * A second press of the same button has to be a different state, or the
   * board would already be in it and a track that had played out would have
   * no way of starting again.
   */
  it('counts the presses, so the same clue can be played twice running', () => {
    const first = matchReducer(answered(1), { type: 'PLAY_CLUE_AUDIO', index: 2 })
    const again = matchReducer(first, { type: 'PLAY_CLUE_AUDIO', index: 2 })
    expect(heard(again)).toEqual({ index: 2, playing: true })
    expect(again.clueSet?.audio?.press).toBeGreaterThan(first.clueSet?.audio?.press ?? 0)
  })

  /*
   * Silence, which the answer stage alone can ask for: before it, a clue is
   * only ever stopped by whatever the host does next.
   */
  it('stops the music once the answer is up, and nowhere before it', () => {
    const playing = matchReducer(answered(1), { type: 'PLAY_CLUE_AUDIO', index: 2 })
    expect(matchReducer(playing, { type: 'STOP_CLUE_AUDIO' }).clueSet?.audio).toBeNull()

    // A clue on the way to the buzz, and the pass's replay: neither can be cut.
    const revealed = run(start(), [{ type: 'PICK_GLYPH', glyph: 'lion' }, { type: 'REVEAL_NEXT' }])
    expect(heard(matchReducer(revealed, { type: 'STOP_CLUE_AUDIO' }))).toEqual({
      index: 0,
      playing: true,
    })
    const passing = matchReducer(passed(1), { type: 'PLAY_CLUE_AUDIO', index: 1 })
    expect(heard(matchReducer(passing, { type: 'STOP_CLUE_AUDIO' }))).toEqual({
      index: 1,
      playing: true,
    })
  })

  /*
   * Sequences' fourth is the card the team is being asked to name. It is one
   * past the clues, and it stays silent until the answer is up - playing it on
   * the pass would hand the opposition the answer it is being asked for.
   */
  it("keeps Sequences' fourth back until the answer is up", () => {
    const passedOn = run(sequenceQuestion(), [{ type: 'REVEAL_NEXT' }, { type: 'WRONG' }])
    expect(heard(matchReducer(passedOn, { type: 'PLAY_CLUE_AUDIO', index: 3 }))).toEqual({
      index: 0,
      playing: false,
    })

    const state = matchReducer(passedOn, { type: 'CORRECT' })
    expect(heard(matchReducer(state, { type: 'PLAY_CLUE_AUDIO', index: 3 }))).toEqual({
      index: 3,
      playing: true,
    })
    // ...and there is no fifth card behind it.
    expect(matchReducer(state, { type: 'PLAY_CLUE_AUDIO', index: 4 }).clueSet?.audio).toBeNull()
  })
})

describe('round transitions', () => {
  /**
   * Plays all six puzzles of the current clue-set round, all answered wrong,
   * and goes on through the title card the round after puts up.
   */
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
    return matchReducer(state, { type: 'NEXT_ROUND' })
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

    // The second wall hands straight on to round 4 - and so to round 4's card,
    // because the wall being played twice is one round, not two.
    state = matchReducer(state, { type: 'NEXT_WALL' })
    expect(state.phase).toBe('intro')
    expect(state.intro?.round).toBe('missingVowels')

    state = matchReducer(state, { type: 'NEXT_ROUND' })
    expect(state.phase).toBe('missingVowels')
    expect(state.vowels?.stage).toBe('category')
  })

  /*
   * The team picked on the setup screen opens Connections and plays the first
   * wall; the other team opens Sequences and plays the second wall.
   */
  it('follows the setup pick when the second team starts', () => {
    let state = run(initMatch(game), [
      { type: 'START_MATCH', firstTeam: 1 },
      { type: 'NEXT_ROUND' },
    ])
    expect(state.clueSet?.activeTeam).toBe(1)

    state = playOutClueSet(state)
    expect(state.clueSet?.activeTeam).toBe(0)

    state = playOutClueSet(state)
    expect(state.phase).toBe('wall')
    expect(state.wall?.team).toBe(1)

    state = run(state, [
      { type: 'PICK_WALL', glyph: 'water' },
      { type: 'NEXT_WALL' },
    ])
    expect(state.phase).toBe('wall')
    expect(state.wall?.team).toBe(0)
    expect(state.wall?.taken).toEqual(['water'])

    state = matchReducer(state, { type: 'NEXT_WALL' })
    expect(state.intro?.round).toBe('missingVowels')
  })
})

describe('the card in front of a round', () => {
  it('is where starting a match lands, one press short of the first question', () => {
    const state = matchReducer(initMatch(game), { type: 'START_MATCH', firstTeam: 1 })
    expect(state.phase).toBe('intro')
    expect(state.intro).toEqual({ round: 'connections', firstTeam: 1 })
    // Nothing of the round exists yet, so nothing can be played over the card.
    expect(state.clueSet).toBeNull()

    const opened = matchReducer(state, { type: 'NEXT_ROUND' })
    expect(opened.phase).toBe('connections')
    expect(opened.intro).toBeNull()
  })

  /*
   * The card sits between working out whose turn it is and the round finding
   * out, so it has to carry the answer across. Sequences is where that bites:
   * its picking team is decided by who went first in Connections, a round that
   * is over by the time the round it decides for actually opens.
   */
  it('carries whose turn it is across to the round', () => {
    const state = matchReducer(start(), { type: 'NEXT_ROUND' })

    expect(state.intro).toEqual({ round: 'sequences', firstTeam: 1 })
    expect(matchReducer(state, { type: 'NEXT_ROUND' }).clueSet?.activeTeam).toBe(1)
  })

  it('ignores everything a round would answer to', () => {
    const card = matchReducer(initMatch(game), { type: 'START_MATCH', firstTeam: 0 })
    for (const action of [
      { type: 'PICK_GLYPH', glyph: 'lion' },
      { type: 'REVEAL_NEXT' },
      { type: 'BUZZ', team: 0 },
      { type: 'TICK' },
    ] satisfies MatchAction[]) {
      expect(matchReducer(card, action)).toEqual(card)
    }
  })

  /* Sudden death is round 4 carried on, not a fifth round, so it has none. */
  it('is not put up in front of sudden death', () => {
    const level = { ...start(), phase: 'missingVowels' as const, clueSet: null }
    expect(matchReducer(level, { type: 'NEXT_ROUND' }).phase).toBe('tiebreak')
  })
})

describe('missing vowels', () => {
  function atVowels(): MatchState {
    let state = start()
    // Skip ahead rather than replaying three rounds. Two NEXT_ROUNDs: one out
    // of the wall onto round 4's title card, one to open the round itself.
    state = { ...state, phase: 'wall', clueSet: null }
    state = run(state, [{ type: 'NEXT_ROUND' }, { type: 'NEXT_ROUND' }])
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

  it('costs nothing for the second team to miss', () => {
    const state = run(atVowels(), [
      { type: 'START_CATEGORY' },
      { type: 'BUZZ', team: 0 },
      { type: 'VOWELS_VERDICT', correct: false },
      { type: 'VOWELS_VERDICT', correct: false },
    ])
    expect(state.teams.map((team) => team.score)).toEqual([-1, 0])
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
    expect(state.vowels?.lockedOut).toEqual([0, 1])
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

  it('times each clue while it is up unanswered', () => {
    let state = atVowels()
    // The category card is not a clue: the round clock runs, this one does not.
    state = run(state, [{ type: 'START_CATEGORY' }])
    expect(state.vowels?.clueSeconds).toBe(0)

    state = run(state, [{ type: 'TICK' }, { type: 'TICK' }])
    expect(state.vowels?.clueSeconds).toBe(2)

    // Still counting while a team is answering.
    state = run(state, [{ type: 'BUZZ', team: 0 }, { type: 'TICK' }])
    expect(state.vowels?.clueSeconds).toBe(3)

    // Frozen once the answer is up...
    state = run(state, [{ type: 'VOWELS_VERDICT', correct: true }, { type: 'TICK' }])
    expect(state.vowels?.clueSeconds).toBe(3)

    // ...and back to zero for the next clue.
    state = run(state, [{ type: 'NEXT_CLUE' }])
    expect(state.vowels?.itemIndex).toBe(1)
    expect(state.vowels?.clueSeconds).toBe(0)
    state = run(state, [{ type: 'TICK' }])
    expect(state.vowels?.clueSeconds).toBe(1)
  })

  it('does not time a new category card', () => {
    let state = run(atVowels(), [{ type: 'START_CATEGORY' }, { type: 'TICK' }])
    // Reveal and move on through the first category's four clues.
    for (let i = 0; i < 8; i++) state = matchReducer(state, { type: 'NEXT_CLUE' })
    expect(state.vowels?.stage).toBe('category')
    expect(state.vowels?.clueSeconds).toBe(0)

    state = run(state, [{ type: 'TICK' }])
    expect(state.vowels?.clueSeconds).toBe(0)
  })

  it('plays every category a game carries, not just four', () => {
    const longer = makeGame()
    longer.rounds.missingVowels.push(makeVowelsGroup(4))
    let state = matchReducer(initMatch(longer), { type: 'START_MATCH', firstTeam: 0 })
    state = run({ ...state, phase: 'wall', clueSet: null }, [
      { type: 'NEXT_ROUND' }, // onto round 4's title card
      { type: 'NEXT_ROUND' }, // and into the round
    ])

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
    // Each round is introduced before it is played, so every handover in this
    // match is two presses: the card goes up, then the round opens behind it.
    expect(state.phase).toBe('intro')
    state = matchReducer(state, { type: 'NEXT_ROUND' })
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
    state = matchReducer(state, { type: 'NEXT_ROUND' })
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

    state = run(state, [{ type: 'NEXT_WALL' }, { type: 'NEXT_ROUND' }])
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
    // The jumper lands in the round rather than on its card: it exists to skip
    // the running order, and the card is part of the running order.
    state = matchReducer(state, { type: 'GO_TO_ROUND', round: 'wall', firstTeam: 1 })
    expect(state.wall?.team).toBe(1)

    // Playing on out of it is the ordinary route, though, card and all.
    state = matchReducer(state, { type: 'NEXT_WALL' })
    expect(state.intro?.round).toBe('missingVowels')
    expect(matchReducer(state, { type: 'NEXT_ROUND' }).phase).toBe('missingVowels')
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
