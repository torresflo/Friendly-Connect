import { describe, expect, it } from 'vitest'
import {
  connectionRevealed,
  initWall,
  livesLeft,
  looseTiles,
  unresolvedRows,
  wallReducer,
} from '../machine/wall'
import type { MatchAction, WallRoundState } from '../machine/types'
import { WALL_SECONDS } from '../scoring'
import { groupTileIds, makeGame } from './fixture'

const game = makeGame()

function apply(state: WallRoundState, actions: MatchAction[]): WallRoundState {
  return actions.reduce((current, action) => wallReducer(current, action, game).state, state)
}

/** Team 0 on the Lion, past the picker and with the wall up. */
function freshWall(): WallRoundState {
  return apply(initWall(0, WALL_SECONDS), [
    { type: 'PICK_WALL', glyph: 'lion' },
    { type: 'REVEAL_WALL' },
  ])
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

describe('picking a wall', () => {
  it('starts on the picker with nothing on the board', () => {
    const state = initWall(0, WALL_SECONDS)
    expect(state.stage).toBe('picking')
    expect(state.glyph).toBeNull()
    expect(state.tiles).toEqual([])
  })

  it('holds the board blank until the host reveals it', () => {
    const picked = apply(initWall(0, WALL_SECONDS), [{ type: 'PICK_WALL', glyph: 'lion' }])
    expect(picked.stage).toBe('ready')
    expect(picked.glyph).toBe('lion')
    expect(picked.tiles).toEqual([])
    expect(picked.running).toBe(false)

    // A tile cannot be touched before there are any, and ticks do nothing.
    const early = apply(picked, [{ type: 'TICK' }])
    expect(early.secondsLeft).toBe(WALL_SECONDS)
  })

  it('lays out the wall its glyph stands for, once revealed', () => {
    const lion = apply(initWall(0, WALL_SECONDS), [
      { type: 'PICK_WALL', glyph: 'lion' },
      { type: 'REVEAL_WALL' },
    ])
    const water = apply(initWall(1, WALL_SECONDS), [
      { type: 'PICK_WALL', glyph: 'water' },
      { type: 'REVEAL_WALL' },
    ])
    expect(lion.stage).toBe('solving')
    expect(lion.tiles).toHaveLength(16)
    expect(lion.tiles.map((tile) => tile.text).sort()).toEqual(
      game.rounds.walls[0].groups.flatMap((group) => group.clues).sort(),
    )
    expect(water.tiles.map((tile) => tile.text).sort()).toEqual(
      game.rounds.walls[1].groups.flatMap((group) => group.clues).sort(),
    )
  })

  it('refuses a taken glyph, and one that stands for no wall at all', () => {
    const taken = apply(initWall(1, WALL_SECONDS, ['lion']), [
      { type: 'PICK_WALL', glyph: 'lion' },
    ])
    expect(taken.stage).toBe('picking')

    const wrong = apply(initWall(0, WALL_SECONDS), [{ type: 'PICK_WALL', glyph: 'two-reeds' }])
    expect(wrong.stage).toBe('picking')
  })

  it('holds the clock until a wall is picked', () => {
    const state = apply(initWall(0, WALL_SECONDS), [
      { type: 'REVEAL_WALL' },
      { type: 'TICK' },
    ])
    expect(state.running).toBe(false)
    expect(state.secondsLeft).toBe(WALL_SECONDS)
  })
})

describe('wall setup', () => {
  it('lays out all sixteen tiles', () => {
    expect(freshWall().tiles).toHaveLength(16)
  })

  it('shuffles deterministically from the layout seed', () => {
    const a = freshWall().tiles.map((tile) => tile.id)
    const b = freshWall().tiles.map((tile) => tile.id)
    expect(a).toEqual(b)
  })

  it('starts the clock with the tiles', () => {
    expect(freshWall().running).toBe(true)
  })

  it('puts the wall up only once', () => {
    const again = wallReducer(freshWall(), { type: 'REVEAL_WALL' }, game).state
    expect(again.tiles).toEqual(freshWall().tiles)
    expect(again.stage).toBe('solving')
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
    const after = wallReducer(state, { type: 'SELECT_TILE', tileId: lockedId }, game).state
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
    // The wall stops rather than going straight to the connections: the host
    // still has the solution to show.
    expect(state.stage).toBe('failed')
  })

  it('counts a shake for every wrong attempt', () => {
    let state = freshWall()
    state = wrongAttempt(state)
    expect(state.shakeToken).toBe(1)
    state = wrongAttempt(state)
    expect(state.shakeToken).toBe(2)
  })

  it('names the four tiles that were rejected', () => {
    const fresh = freshWall()
    const loose = looseTiles(fresh)
    const first = loose[0]!
    const offered = [
      first,
      ...loose.filter((tile) => tile.groupId !== first.groupId).slice(0, 3),
    ]

    const state = apply(
      fresh,
      offered.map((tile) => ({ type: 'SELECT_TILE', tileId: tile.id })),
    )

    // All four, including the one that was never in `selected` - the fourth
    // tile is checked the moment it lands, so the board could not name it.
    expect(state.selected).toEqual([])
    expect([...state.rejected].sort()).toEqual(offered.map((tile) => tile.id).sort())
  })

  it('leaves a resolved group out of the rejected tiles', () => {
    let state = wrongAttempt(freshWall())
    const missed = state.rejected
    expect(missed).toHaveLength(4)

    state = solveGroup(state, 0)
    // A right four does not touch the record: nothing is shaking, and the
    // board's own timer is what says the last rejection is over.
    expect(state.rejected).toEqual(missed)
    expect(state.shakeToken).toBe(1)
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
      state = wallReducer(state, { type: 'TICK' }, game).state
    }
    expect(state.secondsLeft).toBe(0)
    expect(state.stage).toBe('failed')
    expect(state.frozen).toBe(true)
    expect(state.solved).toHaveLength(1)
  })

  it('names resolved groups first, then the ones left standing', () => {
    const state = solveGroup(freshWall(), 2)
    const frozen = wallReducer({ ...state, secondsLeft: 1 }, { type: 'TICK' }, game).state
    expect(frozen.namingOrder).toHaveLength(4)
    expect(frozen.namingOrder[0]).toBe(game.rounds.walls[0].groups[2].id)
  })
})

describe('revealing the connections', () => {
  /** One group resolved, then the clock kills it and the host asks for names. */
  function frozenWall(): WallRoundState {
    const state = solveGroup(freshWall(), 0)
    return apply({ ...state, secondsLeft: 1 }, [{ type: 'TICK' }, { type: 'BEGIN_NAMING' }])
  }

  it('gives nothing away when the wall stops', () => {
    const state = frozenWall()
    expect(state.namingRevealed).toBe(false)
    for (const group of game.rounds.walls[0].groups) {
      expect(connectionRevealed(state, group.id)).toBe(false)
    }
  })

  it('shows the one up now, and no further', () => {
    const state = wallReducer(frozenWall(), { type: 'REVEAL_CONNECTION' }, game).state
    expect(connectionRevealed(state, state.namingOrder[0]!)).toBe(true)
    expect(connectionRevealed(state, state.namingOrder[1]!)).toBe(false)
  })

  it('will not take a verdict on a connection nobody has seen', () => {
    const skipped = wallReducer(frozenWall(), { type: 'NAME_VERDICT', correct: true }, game).state
    expect(skipped.namingIndex).toBe(0)
    expect(skipped.namingResults).toEqual([])
  })

  it('hides the next one again once a verdict is in', () => {
    const state = apply(frozenWall(), [
      { type: 'REVEAL_CONNECTION' },
      { type: 'NAME_VERDICT', correct: true },
    ])
    expect(state.namingIndex).toBe(1)
    expect(state.namingRevealed).toBe(false)
    // The one just marked stays up; the one now due does not.
    expect(connectionRevealed(state, state.namingOrder[0]!)).toBe(true)
    expect(connectionRevealed(state, state.namingOrder[1]!)).toBe(false)
  })
})

describe('a wall that comes out', () => {
  /** One group resolved, then the clock kills it. */
  function failedWall(): WallRoundState {
    const state = solveGroup(freshWall(), 0)
    return wallReducer({ ...state, secondsLeft: 1 }, { type: 'TICK' }, game).state
  }

  it('stops on the board the team left, showing nothing', () => {
    const state = failedWall()
    expect(state.stage).toBe('failed')
    expect(state.running).toBe(false)
    expect(state.solutionShown).toBe(false)
    for (const group of game.rounds.walls[0].groups) {
      expect(connectionRevealed(state, group.id)).toBe(false)
    }
  })

  it('puts the groups the team never found up when the host asks', () => {
    const state = wallReducer(failedWall(), { type: 'SHOW_WALL_SOLUTION' }, game).state
    expect(state.solutionShown).toBe(true)
    const rows = unresolvedRows(state)
    expect(rows).toHaveLength(3)
    expect(rows.every((row) => row.tileIds.length === 4)).toBe(true)
    // Shown, not solved - the board resolves but the score does not move.
    expect(state.solved).toHaveLength(1)
    // And still no connection: that is the team's job, one at a time.
    for (const group of game.rounds.walls[0].groups) {
      expect(connectionRevealed(state, group.id)).toBe(false)
    }
  })

  it('moves on to the connections with or without showing it', () => {
    const straight = wallReducer(failedWall(), { type: 'BEGIN_NAMING' }, game).state
    expect(straight.stage).toBe('naming')
    expect(straight.solutionShown).toBe(false)

    const shown = apply(failedWall(), [
      { type: 'SHOW_WALL_SOLUTION' },
      { type: 'BEGIN_NAMING' },
    ])
    expect(shown.stage).toBe('naming')
    expect(shown.solutionShown).toBe(true)
    expect(shown.namingOrder).toHaveLength(4)
  })

  it('is skipped by a wall the team finished', () => {
    let state = freshWall()
    state = solveGroup(state, 0)
    state = solveGroup(state, 1)
    state = solveGroup(state, 2)
    expect(state.stage).toBe('naming')
    expect(unresolvedRows(state)).toEqual([])
  })

  it('ignores the connections until naming starts', () => {
    const state = wallReducer(failedWall(), { type: 'REVEAL_CONNECTION' }, game).state
    expect(state.namingRevealed).toBe(false)
  })
})

describe('naming and scoring', () => {
  /** Every connection has to be shown before it can be marked. */
  function nameAll(state: WallRoundState, verdicts: boolean[]) {
    return verdicts.reduce(
      (current, correct) =>
        apply(current, [{ type: 'REVEAL_CONNECTION' }, { type: 'NAME_VERDICT', correct }]),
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
    state = apply({ ...state, secondsLeft: 1 }, [{ type: 'TICK' }, { type: 'BEGIN_NAMING' }])
    state = nameAll(state, [true, true, true, true])
    expect(state.awarded).toBe(5)
  })

  it('awards the points to the team playing the wall', () => {
    let state = initWall(1, WALL_SECONDS)
    state = {
      ...state,
      stage: 'naming',
      namingOrder: ['a'],
      namingIndex: 0,
      namingRevealed: true,
    }
    const result = wallReducer(state, { type: 'NAME_VERDICT', correct: true }, game)
    expect(result.award?.team).toBe(1)
  })
})

/**
 * A companion device says whose hands a tap came from. The host omits it and
 * is always allowed, which is why nothing else in the app had to change.
 */
describe('whose wall it is', () => {
  it('ignores a tile tapped by the team whose wall this is not', () => {
    const state = freshWall() // team 0
    const tileId = state.tiles[0]!.id
    const next = wallReducer(state, { type: 'SELECT_TILE', tileId, team: 1 }, game).state

    // Refused outright: the tap leaves the wall exactly as it found it.
    expect(next.selected).toEqual([])
    expect(next).toEqual(state)
  })

  it('treats a tap from the right team exactly like one with no team at all', () => {
    const state = freshWall()
    const tileId = state.tiles[0]!.id
    const withTeam = wallReducer(state, { type: 'SELECT_TILE', tileId, team: 0 }, game).state
    const without = wallReducer(state, { type: 'SELECT_TILE', tileId }, game).state
    expect(withTeam).toEqual(without)
  })

  it('still lets the host select with no team named', () => {
    const state = freshWall()
    const tileId = state.tiles[0]!.id
    const next = wallReducer(state, { type: 'SELECT_TILE', tileId }, game).state
    expect(next.selected).toEqual([tileId])
    expect(next.running).toBe(true)
  })

  it('lets the second team play their own wall', () => {
    const state = apply(initWall(1, WALL_SECONDS), [
      { type: 'PICK_WALL', glyph: 'water' },
      { type: 'REVEAL_WALL' },
    ])
    const tileId = state.tiles[0]!.id
    const next = wallReducer(state, { type: 'SELECT_TILE', tileId, team: 1 }, game).state
    expect(next.selected).toEqual([tileId])
  })

  it('refuses to let the other team clear a selection', () => {
    let state = freshWall()
    state = wallReducer(state, { type: 'SELECT_TILE', tileId: state.tiles[0]!.id }, game).state
    expect(state.selected).toHaveLength(1)

    const meddled = wallReducer(state, { type: 'CLEAR_SELECTION', team: 1 }, game).state
    expect(meddled.selected).toHaveLength(1)

    const cleared = wallReducer(state, { type: 'CLEAR_SELECTION', team: 0 }, game).state
    expect(cleared.selected).toEqual([])
  })
})
