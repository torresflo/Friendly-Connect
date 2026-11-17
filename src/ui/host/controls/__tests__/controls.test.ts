import { describe, expect, it } from 'vitest'
import { initMatch, matchReducer } from '@/engine/machine/match'
import type { MatchAction, MatchState } from '@/engine/machine/types'
import { makeGame, groupTileIds } from '@/engine/__tests__/fixture'
import { controlsFor, signed } from '../controls'

/**
 * The host bar, stage by stage.
 *
 * These tables used to be `useMemo` bodies inside the round components, so
 * checking one meant rendering a whole screen. Out here they are functions of
 * `(state, dispatch)` and can be walked through in a loop - which is how the
 * one rule that really matters gets asserted: points are only ever offered at
 * the moment the engine will actually award them.
 */

const game = makeGame()

function run(state: MatchState, actions: MatchAction[]): MatchState {
  return actions.reduce(matchReducer, state)
}

/** On the first question of Connections, past the card that introduces it. */
function started(): MatchState {
  return run(initMatch(game), [
    { type: 'SET_TEST_MODE', enabled: true },
    { type: 'START_MATCH', firstTeam: 0 },
    { type: 'NEXT_ROUND' },
  ])
}

/** The bar's buttons for a state, as ids and as labels. */
function bar(state: MatchState) {
  const controls = controlsFor(state, () => {})
  return {
    ids: controls.map((control) => control.id),
    labels: controls.map((control) => control.label),
    keys: controls.map((control) => control.hotkey).filter(Boolean),
    controls,
  }
}

describe('signed', () => {
  it('writes a point value the way a button says it, minus sign and all', () => {
    expect(signed(5)).toBe('+5')
    expect(signed(1)).toBe('+1')
    expect(signed(-1)).toBe('−1')
  })
})

describe('the card in front of a round', () => {
  it('offers one button, which names the round it is about to open', () => {
    const card = matchReducer(initMatch(game), { type: 'START_MATCH', firstTeam: 0 })
    const { ids, labels, keys } = bar(card)
    expect(ids).toEqual(['start-round'])
    expect(labels).toEqual(['Start Connections'])
    // Space, where every "on with it" in the match is.
    expect(keys).toEqual([' '])
  })
})

describe('rounds 1 and 2', () => {
  it('offers nothing but a hint while the team is picking', () => {
    const { ids, controls } = bar(started())
    expect(ids).toEqual(['pick-hint'])
    expect(controls[0]!.disabled).toBe(true)
  })

  it('will not offer a buzz before the first clue is up', () => {
    const picked = run(started(), [{ type: 'PICK_GLYPH', glyph: 'two-reeds' }])
    const before = bar(picked).controls.find((control) => control.id === 'buzz')
    expect(before!.disabled).toBe(true)

    const revealed = run(picked, [{ type: 'REVEAL_NEXT' }])
    const after = bar(revealed).controls.find((control) => control.id === 'buzz')
    expect(after!.disabled).toBe(false)
  })

  it('prices the buzz at what the question is worth right now', () => {
    let state = run(started(), [{ type: 'PICK_GLYPH', glyph: 'two-reeds' }, { type: 'REVEAL_NEXT' }])
    expect(bar(state).labels).toContain('Buzz (+5)')

    state = matchReducer(state, { type: 'REVEAL_NEXT' })
    expect(bar(state).labels).toContain('Buzz (+3)')
  })

  it('freezes the value at the buzz, not at the board', () => {
    const state = run(started(), [
      { type: 'PICK_GLYPH', glyph: 'two-reeds' },
      { type: 'REVEAL_NEXT' },
      { type: 'BUZZ', team: 0 },
    ])
    // One shot, and it is still worth five even though four clues could fit.
    expect(bar(state).ids).toEqual(['correct', 'wrong'])
    expect(bar(state).labels).toContain('Correct (+5)')
  })

  it('closes the buzz when the clock does, and leaves only the pass', () => {
    let state = run(started(), [{ type: 'PICK_GLYPH', glyph: 'two-reeds' }, { type: 'REVEAL_NEXT' }])
    while (state.clueSet!.secondsLeft > 0) state = matchReducer(state, { type: 'TICK' })

    const { controls, labels } = bar(state)
    expect(controls.find((control) => control.id === 'buzz')!.disabled).toBe(true)
    expect(labels).toContain('Out of time')
    expect(controls.find((control) => control.id === 'wrong')!.disabled).toBe(false)
  })

  it('offers the bonus to the opposition, and then the next question', () => {
    let state = run(started(), [
      { type: 'PICK_GLYPH', glyph: 'two-reeds' },
      { type: 'REVEAL_NEXT' },
      { type: 'BUZZ', team: 0 },
      { type: 'WRONG' },
    ])
    expect(bar(state).ids).toEqual(['bonus-correct', 'bonus-wrong'])
    expect(bar(state).labels).toContain('Bonus correct (+1)')

    state = matchReducer(state, { type: 'WRONG' })
    expect(bar(state).ids).toEqual(['next'])
  })
})

describe('the wall', () => {
  function atWall(): MatchState {
    return run(started(), [
      { type: 'GO_TO_ROUND', round: 'wall', firstTeam: 0 },
      { type: 'PICK_WALL', glyph: 'lion' },
    ])
  }

  it('holds the tiles back until the host puts them up', () => {
    expect(bar(atWall()).ids).toEqual(['reveal-wall'])
  })

  it('offers only a way to clear a selection while the wall is being solved', () => {
    const solving = run(atWall(), [{ type: 'REVEAL_WALL' }])
    const { ids, controls } = bar(solving)
    expect(ids).toEqual(['clear'])
    // Nothing selected, so there is nothing to clear.
    expect(controls[0]!.disabled).toBe(true)

    const picked = matchReducer(solving, {
      type: 'SELECT_TILE',
      tileId: groupTileIds(game, 0, 0)[0]!,
    })
    expect(bar(picked).controls[0]!.disabled).toBe(false)
  })

  it('offers the solved wall first, then the connections, on a wall that stopped', () => {
    let state = run(atWall(), [{ type: 'REVEAL_WALL' }])
    while (state.wall!.stage === 'solving') state = matchReducer(state, { type: 'TICK' })

    expect(bar(state).ids).toEqual(['show-solution', 'begin-naming'])
    // Space is on the solved wall until it is up; then it moves to the naming.
    expect(bar(state).controls[0]!.hotkey).toBe(' ')

    state = matchReducer(state, { type: 'SHOW_WALL_SOLUTION' })
    expect(bar(state).ids).toEqual(['begin-naming'])
    expect(bar(state).controls[0]!.hotkey).toBe(' ')
  })

  it('gives no verdict until the connection is on the board', () => {
    let state = run(atWall(), [{ type: 'REVEAL_WALL' }])
    for (let group = 0; group < 3; group++) {
      for (const tileId of groupTileIds(game, 0, group)) {
        state = matchReducer(state, { type: 'SELECT_TILE', tileId })
      }
    }
    expect(state.wall!.stage).toBe('naming')
    expect(bar(state).ids).toEqual(['reveal-connection'])

    state = matchReducer(state, { type: 'REVEAL_CONNECTION' })
    expect(bar(state).ids).toEqual(['named-yes', 'named-no'])
  })
})

describe('missing vowels', () => {
  function atVowels(): MatchState {
    return run(started(), [{ type: 'GO_TO_ROUND', round: 'missingVowels' }])
  }

  it('names the category on the button that starts it', () => {
    expect(bar(atVowels()).labels).toEqual(['Start "Category 0"'])
  })

  it('offers both buzzers, and takes one away once that team has missed', () => {
    let state = run(atVowels(), [{ type: 'START_CATEGORY' }])
    expect(bar(state).ids).toEqual(['buzz-a', 'buzz-b', 'skip'])
    expect(bar(state).keys).toEqual(['a', 'l', ' '])

    state = run(state, [{ type: 'BUZZ', team: 0 }, { type: 'VOWELS_VERDICT', correct: false }])
    // Team A is out, and the clue is with Team B - so there is no buzz at all.
    expect(bar(state).ids).toEqual(['right', 'wrong'])

    state = run(state, [{ type: 'VOWELS_VERDICT', correct: false }])
    expect(bar(state).ids).toEqual(['next'])
  })

  it('shows the penalty on Wrong for the first team to answer', () => {
    const state = run(atVowels(), [{ type: 'START_CATEGORY' }, { type: 'BUZZ', team: 0 }])
    expect(bar(state).labels).toEqual(['Correct (+1)', 'Wrong (−1)'])
  })

  it('shows no penalty on Wrong for the team the clue was passed to', () => {
    const state = run(atVowels(), [
      { type: 'START_CATEGORY' },
      { type: 'BUZZ', team: 0 },
      { type: 'VOWELS_VERDICT', correct: false },
    ])
    expect(bar(state).labels).toEqual(['Correct (+1)', 'Wrong'])
  })
})

describe('sudden death', () => {
  function atTiebreak(): MatchState {
    return matchReducer(
      { ...run(started(), [{ type: 'GO_TO_ROUND', round: 'missingVowels' }]), vowels: null },
      { type: 'NEXT_ROUND' },
    )
  }

  it('names the category on the button that puts the clue up', () => {
    const state = atTiebreak()
    expect(state.phase).toBe('tiebreak')
    expect(bar(state).labels).toEqual(['Start "Tiebreak category"'])
  })

  it('offers two buzzers and no way past the clue', () => {
    const state = run(atTiebreak(), [{ type: 'START_CATEGORY' }])
    // Round 4 has a third button here - "nobody has it". Sudden death cannot
    // afford one: skipping would leave the match level with nothing left.
    expect(bar(state).ids).toEqual(['buzz-a', 'buzz-b'])
    expect(bar(state).keys).toEqual(['a', 'l'])
  })

  it('says on both buttons that the verdict ends the match', () => {
    const state = run(atTiebreak(), [{ type: 'START_CATEGORY' }, { type: 'BUZZ', team: 0 }])
    expect(bar(state).labels).toEqual(['Correct - wins it (+1)', 'Wrong - loses it (−1)'])
  })

  it('ends on the final scores', () => {
    const state = run(atTiebreak(), [
      { type: 'START_CATEGORY' },
      { type: 'BUZZ', team: 0 },
      { type: 'VOWELS_VERDICT', correct: true },
    ])
    expect(bar(state).labels).toEqual(['Final scores'])
  })
})

describe('every phase', () => {
  it('offers nothing at setup or at the final scores', () => {
    expect(bar(initMatch(game)).ids).toEqual([])
    const final = run(started(), [
      { type: 'GO_TO_ROUND', round: 'missingVowels' },
      // Level scores would go to sudden death instead, which has a bar of its
      // own; the final screen is only reached with a winner already decided.
      { type: 'ADJUST_SCORE', team: 0, delta: 1 },
      { type: 'NEXT_ROUND' },
    ])
    expect(final.phase).toBe('final')
    expect(bar(final).ids).toEqual([])
  })

  it('never binds one key to two buttons', () => {
    const states: MatchState[] = [
      matchReducer(initMatch(game), { type: 'START_MATCH', firstTeam: 0 }),
      started(),
      run(started(), [{ type: 'PICK_GLYPH', glyph: 'two-reeds' }, { type: 'REVEAL_NEXT' }]),
      run(started(), [
        { type: 'PICK_GLYPH', glyph: 'two-reeds' },
        { type: 'REVEAL_NEXT' },
        { type: 'BUZZ', team: 0 },
      ]),
      run(started(), [{ type: 'GO_TO_ROUND', round: 'wall', firstTeam: 0 }]),
      run(started(), [{ type: 'GO_TO_ROUND', round: 'missingVowels' }, { type: 'START_CATEGORY' }]),
    ]

    for (const state of states) {
      const keys = bar(state).keys
      expect(new Set(keys).size, `${state.phase} binds a key twice`).toBe(keys.length)
    }
  })
})
