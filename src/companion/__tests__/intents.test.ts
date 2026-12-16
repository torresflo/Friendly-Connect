import { describe, expect, it } from 'vitest'
import { initMatch, matchReducer } from '@/engine/machine/match'
import type { MatchAction, MatchState } from '@/engine/machine/types'
import { CLUE_SET_SECONDS } from '@/engine/scoring'
import { makeGame, groupTileIds } from '@/engine/__tests__/fixture'
import { resolveIntent } from '../intents'
import { tileAlias } from '../view'
import type { DeviceMessage, Slot } from '../protocol'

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

function atWall(team: Slot = 0): MatchState {
  return run(started(), [
    { type: 'GO_TO_ROUND', round: 'wall', firstTeam: team },
    { type: 'PICK_WALL', glyph: 'lion' },
    { type: 'REVEAL_WALL' },
  ])
}

function revealing(): MatchState {
  return run(started(), [{ type: 'PICK_GLYPH', glyph: 'two-reeds' }, { type: 'REVEAL_NEXT' }])
}

function vowelsPlaying(): MatchState {
  return run(started(), [
    { type: 'GO_TO_ROUND', round: 'missingVowels' },
    { type: 'START_CATEGORY' },
  ])
}

/** Sudden death, reached the only way it can be: a level match ending round 4. */
function atTiebreak(): MatchState {
  const level = { ...run(started(), [{ type: 'GO_TO_ROUND', round: 'missingVowels' }]), vowels: null }
  return matchReducer(level, { type: 'NEXT_ROUND' })
}

function tiebreakPlaying(): MatchState {
  return run(atTiebreak(), [{ type: 'START_CATEGORY' }])
}

describe('buzzing', () => {
  it('lets the active team buzz once a clue is up', () => {
    expect(resolveIntent(revealing(), 0, { t: 'buzz', nonce: 1 })).toEqual({
      kind: 'dispatch',
      action: { type: 'BUZZ', team: 0 },
    })
  })

  it('tells the other team it is not their question', () => {
    expect(resolveIntent(revealing(), 1, { t: 'buzz', nonce: 1 })).toEqual({
      kind: 'reject',
      reason: 'not-your-turn',
    })
  })

  it('tells a keen team to wait for the first clue', () => {
    const picked = run(started(), [{ type: 'PICK_GLYPH', glyph: 'two-reeds' }])
    expect(resolveIntent(picked, 0, { t: 'buzz', nonce: 1 })).toEqual({
      kind: 'reject',
      reason: 'too-early',
    })
  })

  it('tells a team that ran out of time so', () => {
    let out = revealing()
    for (let i = 0; i < CLUE_SET_SECONDS; i++) out = matchReducer(out, { type: 'TICK' })
    expect(resolveIntent(out, 0, { t: 'buzz', nonce: 1 })).toEqual({
      kind: 'reject',
      reason: 'out-of-time',
    })
  })

  it('tells the loser of a race that someone got there first', () => {
    const buzzed = run(revealing(), [{ type: 'BUZZ', team: 0 }])
    expect(resolveIntent(buzzed, 1, { t: 'buzz', nonce: 1 })).toEqual({
      kind: 'reject',
      reason: 'someone-buzzed',
    })
  })

  it('lets either team buzz in round 4, until a miss hands the clue over', () => {
    const playing = vowelsPlaying()
    expect(resolveIntent(playing, 0, { t: 'buzz', nonce: 1 }).kind).toBe('dispatch')
    expect(resolveIntent(playing, 1, { t: 'buzz', nonce: 1 }).kind).toBe('dispatch')

    // A miss passes the clue straight to the other team, so there is nothing
    // left to buzz for - not for the team that missed, nor for the one on it.
    const missed = run(playing, [{ type: 'BUZZ', team: 0 }, { type: 'VOWELS_VERDICT', correct: false }])
    for (const slot of [0, 1] as const) {
      expect(resolveIntent(missed, slot, { t: 'buzz', nonce: 1 })).toEqual({
        kind: 'reject',
        reason: 'someone-buzzed',
      })
    }
  })

  it('refuses a buzz during the wall, where there is nothing to buzz for', () => {
    expect(resolveIntent(atWall(), 0, { t: 'buzz', nonce: 1 })).toEqual({
      kind: 'reject',
      reason: 'not-now',
    })
  })

  it('says the match is paused when it is', () => {
    const paused = run(revealing(), [{ type: 'SET_PAUSED', paused: true }])
    expect(resolveIntent(paused, 0, { t: 'buzz', nonce: 1 })).toEqual({
      kind: 'reject',
      reason: 'paused',
    })
  })

  it('refuses a buzz before the match starts', () => {
    expect(resolveIntent(initMatch(game), 0, { t: 'buzz', nonce: 1 })).toEqual({
      kind: 'reject',
      reason: 'not-now',
    })
  })
})

describe('sudden death', () => {
  it('lets either team buzz for the spare clue', () => {
    for (const slot of [0, 1] as Slot[]) {
      expect(resolveIntent(tiebreakPlaying(), slot, { t: 'buzz', nonce: 1 })).toEqual({
        kind: 'dispatch',
        action: { type: 'BUZZ', team: slot },
      })
    }
  })

  it('says nothing is open while the category is still up', () => {
    expect(resolveIntent(atTiebreak(), 0, { t: 'buzz', nonce: 1 })).toEqual({
      kind: 'reject',
      reason: 'not-now',
    })
  })

  it('turns away a second buzz, and never blames a lockout for it', () => {
    const held = run(tiebreakPlaying(), [{ type: 'BUZZ', team: 0 }])
    expect(resolveIntent(held, 1, { t: 'buzz', nonce: 1 })).toEqual({
      kind: 'reject',
      reason: 'someone-buzzed',
    })

    // Once the verdict is in the match is over, so there is nothing to buzz
    // for - "not now" rather than "you're out on this one".
    const over = matchReducer(held, { type: 'VOWELS_VERDICT', correct: false })
    for (const slot of [0, 1] as Slot[]) {
      expect(resolveIntent(over, slot, { t: 'buzz', nonce: 1 })).toEqual({
        kind: 'reject',
        reason: 'not-now',
      })
    }
  })
})

describe('the wall', () => {
  it('translates a board position into the engine\'s own tile id', () => {
    const state = atWall()
    const target = state.wall!.tiles[5]!
    const alias = tileAlias(state.wall!, target.id)!
    expect(resolveIntent(state, 0, { t: 'tile', tileId: alias, nonce: 1 })).toEqual({
      kind: 'dispatch',
      action: { type: 'SELECT_TILE', tileId: target.id, team: 0 },
    })
  })

  it('refuses a tap from the team whose wall it is not', () => {
    const state = atWall(0)
    const alias = tileAlias(state.wall!, state.wall!.tiles[0]!.id)!
    expect(resolveIntent(state, 1, { t: 'tile', tileId: alias, nonce: 1 })).toEqual({
      kind: 'reject',
      reason: 'not-your-turn',
    })
  })

  it('ignores a tap on a tile that is not there', () => {
    const state = atWall()
    expect(resolveIntent(state, 0, { t: 'tile', tileId: '999', nonce: 1 }).kind).toBe('ignore')
    expect(resolveIntent(state, 0, { t: 'tile', tileId: '', nonce: 1 }).kind).toBe('ignore')
  })

  it('ignores a fifth tile rather than rejecting it', () => {
    const state = atWall()
    const four = state.wall!.tiles.slice(0, 4).map((tile) => tile.id)
    // Four tiles that are not a group, so the selection is cleared by the
    // engine - pick a state where four are genuinely held instead.
    const held = four.slice(0, 3).reduce(
      (s, tileId): MatchState => matchReducer(s, { type: 'SELECT_TILE', tileId }),
      state,
    )
    expect(held.wall?.selected).toHaveLength(3)
    const fourth = tileAlias(held.wall!, state.wall!.tiles[3]!.id)!
    expect(resolveIntent(held, 0, { t: 'tile', tileId: fourth, nonce: 1 }).kind).toBe('dispatch')
  })

  it('lets a selected tile be tapped again to deselect it', () => {
    const state = atWall()
    const first = state.wall!.tiles[0]!
    const selected = matchReducer(state, { type: 'SELECT_TILE', tileId: first.id })
    const alias = tileAlias(selected.wall!, first.id)!
    expect(resolveIntent(selected, 0, { t: 'tile', tileId: alias, nonce: 1 }).kind).toBe('dispatch')
  })

  it('refuses taps once the wall is frozen', () => {
    let state = atWall()
    // Burn the clock down; expiry freezes the wall and moves to naming.
    state = matchReducer(state, { type: 'SELECT_TILE', tileId: state.wall!.tiles[0]!.id })
    for (let i = 0; i < state.settings.wallSeconds + 1; i++) {
      state = matchReducer(state, { type: 'TICK' })
    }
    expect(state.wall?.frozen).toBe(true)
    expect(resolveIntent(state, 0, { t: 'tile', tileId: '0', nonce: 1 })).toEqual({
      kind: 'reject',
      reason: 'not-now',
    })
  })

  it('clears a selection only for the team that owns the wall', () => {
    const state = matchReducer(atWall(), {
      type: 'SELECT_TILE',
      tileId: atWall().wall!.tiles[0]!.id,
    })
    expect(resolveIntent(state, 0, { t: 'clear', nonce: 1 })).toEqual({
      kind: 'dispatch',
      action: { type: 'CLEAR_SELECTION', team: 0 },
    })
    expect(resolveIntent(state, 1, { t: 'clear', nonce: 1 })).toEqual({
      kind: 'reject',
      reason: 'not-your-turn',
    })
  })

  it('ignores a clear when nothing is selected', () => {
    expect(resolveIntent(atWall(), 0, { t: 'clear', nonce: 1 }).kind).toBe('ignore')
  })
})

/**
 * `resolveIntent` restates guards that really live in the engine, so that a
 * phone can be told *why* a tap did nothing. Restated knowledge drifts.
 *
 * This is the test that stops it: for a broad table of states, whatever
 * `resolveIntent` predicts must match what `matchReducer` actually does. Every
 * guard in this codebase refuses by returning the same state object, so
 * "nothing happened" is checkable by identity.
 */
describe('agreement with the engine', () => {
  function statesToCheck(): [string, MatchState][] {
    const solved = run(atWall(), [
      ...groupTileIds(game, 0, 0).map((tileId): MatchAction => ({ type: 'SELECT_TILE', tileId })),
    ])
    return [
      ['setup', initMatch(game)],
      // Nothing is playable while a round is being introduced, and a phone has
      // to be told so rather than left with a live-looking buzzer.
      ['round card', matchReducer(initMatch(game), { type: 'START_MATCH', firstTeam: 0 })],
      ['picking', started()],
      ['revealing', revealing()],
      ['revealed nothing yet', run(started(), [{ type: 'PICK_GLYPH', glyph: 'two-reeds' }])],
      ['buzzed', run(revealing(), [{ type: 'BUZZ', team: 0 }])],
      ['bonus', run(revealing(), [{ type: 'WRONG' }])],
      ['answer', run(revealing(), [{ type: 'BUZZ', team: 0 }, { type: 'CORRECT' }])],
      ['wall picking', run(started(), [{ type: 'GO_TO_ROUND', round: 'wall', firstTeam: 0 }])],
      ['wall picked, not yet up', run(started(), [
        { type: 'GO_TO_ROUND', round: 'wall', firstTeam: 0 },
        { type: 'PICK_WALL', glyph: 'lion' },
      ])],
      ['wall solving', atWall()],
      ['wall part solved', solved],
      ['question paused', run(revealing(), [{ type: 'SET_PAUSED', paused: true }])],
      ['wall paused', run(atWall(), [{ type: 'SET_PAUSED', paused: true }])],
      ['vowels paused', run(vowelsPlaying(), [{ type: 'SET_PAUSED', paused: true }])],
      ['vowels category', run(started(), [{ type: 'GO_TO_ROUND', round: 'missingVowels' }])],
      ['vowels playing', vowelsPlaying()],
      ['vowels buzzed', run(vowelsPlaying(), [{ type: 'BUZZ', team: 0 }])],
      ['vowels locked out', run(vowelsPlaying(), [
        { type: 'BUZZ', team: 0 },
        { type: 'VOWELS_VERDICT', correct: false },
      ])],
      ['tiebreak category', atTiebreak()],
      ['tiebreak playing', tiebreakPlaying()],
      ['tiebreak buzzed', run(tiebreakPlaying(), [{ type: 'BUZZ', team: 0 }])],
      ['tiebreak lost', run(tiebreakPlaying(), [
        { type: 'BUZZ', team: 0 },
        { type: 'VOWELS_VERDICT', correct: false },
      ])],
      ['tiebreak won', run(tiebreakPlaying(), [
        { type: 'BUZZ', team: 0 },
        { type: 'VOWELS_VERDICT', correct: true },
      ])],
    ]
  }

  for (const [name, state] of statesToCheck()) {
    for (const slot of [0, 1] as Slot[]) {
      it(`predicts the reducer for slot ${slot} during ${name}`, () => {
        const messages: DeviceMessage[] = [
          { t: 'buzz', nonce: 1 },
          { t: 'clear', nonce: 2 },
          // Every real tile on the board, by its device-side name.
          ...(state.wall?.tiles ?? []).map(
            (_, index): DeviceMessage => ({ t: 'tile', tileId: String(index), nonce: 3 }),
          ),
        ]

        for (const message of messages) {
          const outcome = resolveIntent(state, slot, message)
          if (outcome.kind === 'ignore') continue

          // For a rejection, feed the engine the action this intent *would*
          // have produced, so the claim "the engine would refuse this" is
          // actually put to the engine rather than assumed.
          const action =
            outcome.kind === 'dispatch' ? outcome.action : wouldBe(state, slot, message)
          if (!action) continue

          const after = matchReducer(state, action)
          const where = `${name}/slot ${slot}/${message.t}`
          /*
           * By value, not by reference: `match.ts` spreads a fresh MatchState
           * on every delegated action, so an action the round reducer refused
           * still comes back as a new - but equal - object.
           */
          if (outcome.kind === 'reject') {
            expect(after, `${where}: rejected, but the engine acted on it`).toStrictEqual(state)
          } else {
            expect(after, `${where}: dispatched, but the engine ignored it`).not.toStrictEqual(state)
          }
        }
      })
    }
  }

  /** The action a message maps to, whether or not `resolveIntent` allows it. */
  function wouldBe(state: MatchState, slot: Slot, message: DeviceMessage): MatchAction | null {
    switch (message.t) {
      case 'buzz':
        return { type: 'BUZZ', team: slot }
      case 'clear':
        return { type: 'CLEAR_SELECTION', team: slot }
      case 'tile': {
        const tileId = state.wall?.tiles[Number(message.tileId)]?.id
        return tileId ? { type: 'SELECT_TILE', tileId, team: slot } : null
      }
      default:
        return null
    }
  }
})
