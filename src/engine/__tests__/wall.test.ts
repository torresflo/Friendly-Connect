import { describe, expect, it } from 'vitest'
import { initWall, livesLeft, looseTiles, wallReducer } from '../machine/wall'
import type { MatchAction, WallRoundState } from '../machine/types'
import { WALL_SECONDS } from '../scoring'
import { groupTileIds, makeGame } from './fixture'

const game = makeGame()

function freshWall(): WallRoundState {
  return initWall(game.rounds.walls[0], 0, WALL_SECONDS)
}

function apply(state: WallRoundState, actions: MatchAction[]): WallRoundState {
  return actions.reduce((current, action) => wallReducer(current, action).state, state)
}

/** Selects the four tiles of one real group, resolving it. */
function solveGroup(state: WallRoundState, groupIndex: number): WallRoundState {
  return apply(
    state,
    groupTileIds(game, 0, groupIndex).map((tileId) => ({ type: 'SELECT_TILE', tileId })),
  )
}

/** Picks four tiles that are deliberately not a group. */
function wrongAttempt(state: WallRoundState): WallRoundState {
  const loose = looseTiles(state)
  const first = loose[0]!
  const mismatched = loose.filter((tile) => tile.groupId !== first.groupId).slice(0, 3)
  return apply(
    state,
    [first, ...mismatched].map((tile) => ({ type: 'SELECT_TILE', tileId: tile.id })),
  )
}

describe('wall setup', () => {
  it('lays out all sixteen tiles', () => {
    expect(freshWall().tiles).toHaveLength(16)
  })

  it('shuffles deterministically from the layout seed', () => {
    const a = freshWall().tiles.map((tile) => tile.id)
    const b = freshWall().tiles.map((tile) => tile.id)
    expect(a).toEqual(b)
  })

  it('does not start the clock until a tile is touched', () => {
    const state = freshWall()
    expect(state.running).toBe(false)
    const started = wallReducer(state, {
      type: 'SELECT_TILE',
      tileId: state.tiles[0]!.id,
    }).state
    expect(started.running).toBe(true)
  })

  it('lets the host start the clock without touching a tile', () => {
    const started = wallReducer(freshWall(), { type: 'TOGGLE_TIMER' }).state
    expect(started.running).toBe(true)
  })

  it('ignores ticks while the clock has not been started', () => {
    const state = wallReducer(freshWall(), { type: 'TICK' }).state
    expect(state.secondsLeft).toBe(WALL_SECONDS)
  })
})

describe('selection', () => {
  it('toggles a tile off when clicked twice', () => {
    const state = freshWall()
    const id = state.tiles[0]!.id
    const after = apply(state, [
      { type: 'SELECT_TILE', tileId: id },
      { type: 'SELECT_TILE', tileId: id },
    ])
    expect(after.selected).toEqual([])
  })

  it('ignores tiles already locked into a resolved group', () => {
    const state = solveGroup(freshWall(), 0)
    const lockedId = groupTileIds(game, 0, 0)[0]!
    const after = wallReducer(state, { type: 'SELECT_TILE', tileId: lockedId }).state
    expect(after.selected).toEqual([])
  })
})

describe('lives', () => {
  it('allows unlimited wrong attempts before two groups are resolved', () => {
    let state = freshWall()
    for (let i = 0; i < 10; i++) state = wrongAttempt(state)
    expect(state.stage).toBe('solving')
    expect(state.frozen).toBe(false)
    expect(livesLeft(state)).toBeNull()
    expect(state.strikes).toBe(0)
  })

  it('grants exactly three lives once two groups are resolved', () => {
    let state = solveGroup(solveGroup(freshWall(), 0), 1)
    expect(livesLeft(state)).toBe(3)

    state = wrongAttempt(state)
    expect(livesLeft(state)).toBe(2)
    state = wrongAttempt(state)
    expect(livesLeft(state)).toBe(1)
    expect(state.stage).toBe('solving')

    state = wrongAttempt(state)
    expect(livesLeft(state)).toBe(0)
    expect(state.frozen).toBe(true)
    expect(state.stage).toBe('naming')
  })

  it('counts a shake for every wrong attempt', () => {
    let state = freshWall()
    state = wrongAttempt(state)
    expect(state.shakeToken).toBe(1)
    state = wrongAttempt(state)
    expect(state.shakeToken).toBe(2)
  })
})

describe('resolving', () => {
  it('resolves the fourth group for free once three are found', () => {
    let state = freshWall()
    state = solveGroup(state, 0)
    state = solveGroup(state, 1)
    state = solveGroup(state, 2)
    expect(state.solved).toHaveLength(4)
    expect(state.stage).toBe('naming')
    expect(state.running).toBe(false)
    expect(state.frozen).toBe(false)
  })

  it('keeps whatever was resolved when the clock runs out', () => {
    let state = solveGroup(freshWall(), 0)
    for (let i = 0; i < WALL_SECONDS; i++) {
      state = wallReducer(state, { type: 'TICK' }).state
    }
    expect(state.secondsLeft).toBe(0)
    expect(state.stage).toBe('naming')
    expect(state.frozen).toBe(true)
    expect(state.solved).toHaveLength(1)
  })

  it('names resolved groups first, then the ones left standing', () => {
    const state = solveGroup(freshWall(), 2)
    const frozen = wallReducer(
      { ...state, secondsLeft: 1 },
      { type: 'TICK' },
    ).state
    expect(frozen.namingOrder).toHaveLength(4)
    expect(frozen.namingOrder[0]).toBe(game.rounds.walls[0].groups[2].id)
  })
})

describe('naming and scoring', () => {
  function nameAll(state: WallRoundState, verdicts: boolean[]) {
    return verdicts.reduce(
      (current, correct) => wallReducer(current, { type: 'NAME_VERDICT', correct }).state,
      state,
    )
  }

  it('scores a perfect wall as exactly 10', () => {
    let state = freshWall()
    state = solveGroup(state, 0)
    state = solveGroup(state, 1)
    state = solveGroup(state, 2)
    state = nameAll(state, [true, true, true, true])
    expect(state.stage).toBe('done')
    expect(state.awarded).toBe(10)
  })

  it('withholds the bonus when a connection is missed', () => {
    let state = freshWall()
    state = solveGroup(state, 0)
    state = solveGroup(state, 1)
    state = solveGroup(state, 2)
    state = nameAll(state, [true, true, true, false])
    expect(state.awarded).toBe(7)
  })

  it('scores connections for groups the team never resolved', () => {
    // One group resolved, then the clock kills it: 1 group + 4 connections.
    let state = solveGroup(freshWall(), 0)
    state = wallReducer({ ...state, secondsLeft: 1 }, { type: 'TICK' }).state
    state = nameAll(state, [true, true, true, true])
    expect(state.awarded).toBe(5)
  })

  it('awards the points to the team playing the wall', () => {
    let state = initWall(game.rounds.walls[1], 1, WALL_SECONDS)
    state = { ...state, stage: 'naming', namingOrder: ['a'], namingIndex: 0 }
    const result = wallReducer(state, { type: 'NAME_VERDICT', correct: true })
    expect(result.award?.team).toBe(1)
  })
})
