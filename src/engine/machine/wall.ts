import { WALL_GLYPHS, wallIndexForGlyph, type GlyphId } from '../glyphs'
import { hashSeed, makeRng, shuffle } from '../rng'
import { WALL_LIVES, wallLivesActive, wallScore } from '../scoring'
import type { GameFile, Wall } from '../schema'
import type { MatchAction, SolvedGroup, TeamIndex, WallRoundState, WallTile } from './types'

/**
 * Round 3, the Connecting Wall. There are two walls and two teams.
 *
 *   picking -> ready -> solving -> naming -> done
 *                          \-> failed -/
 *
 * Picking: the team chooses the Lion or the Water, and that is the wall they
 * get. The team that plays second is offered the same two with the first
 * team's choice already taken.
 *
 * Ready: the wall is chosen but the board is still blank. The tiles go up all
 * at once when the host reveals them, and the clock starts with them - the
 * same beat rounds 1 and 2 put their first clue on.
 *
 * While solving: pick four tiles and they are checked automatically. Wrong
 * attempts are free until two groups are resolved; after that the team has
 * three lives. Resolving the third group resolves the fourth for free.
 * The clock freezes the wall on expiry.
 *
 * Failed: the clock ran out or the lives went. The board stops as the team
 * left it, and the host can put the groups they never found up before moving
 * on - the wall comes out, but its connections do not. A team that finished
 * skips this: their board is already resolved.
 *
 * Then naming: nothing is given away when the wall stops. The host reveals
 * one connection at a time and marks it before moving to the next.
 */

export function buildTiles(wall: Wall): WallTile[] {
  const tiles: WallTile[] = []
  wall.groups.forEach((group) => {
    group.clues.forEach((text, index) => {
      tiles.push({ id: `${group.id}:${index}`, text, groupId: group.id })
    })
  })
  return shuffle(tiles, makeRng(wall.layoutSeed || hashSeed(wall.id)))
}

/**
 * A wall before its hieroglyph is chosen. `taken` is what the other team has
 * already had - empty for the team that picks first.
 */
export function initWall(
  team: TeamIndex,
  seconds: number,
  taken: GlyphId[] = [],
): WallRoundState {
  return {
    team,
    glyph: null,
    taken,
    tiles: [],
    selected: [],
    solved: [],
    strikes: 0,
    secondsLeft: seconds,
    running: false,
    shakeToken: 0,
    rejected: [],
    frozen: false,
    solutionShown: false,
    stage: 'picking',
    namingOrder: [],
    namingIndex: 0,
    namingRevealed: false,
    namingResults: [],
    awarded: null,
  }
}

/** The wall the team picked, or null while they are still choosing. */
export function wallFor(state: WallRoundState, game: GameFile): Wall | null {
  if (state.glyph === null) return null
  return game.rounds.walls[wallIndexForGlyph(state.glyph)] ?? null
}

/**
 * Whether this group's connection is on the board. During naming that is the
 * ones already marked plus, once the host has shown it, the one up now.
 */
export function connectionRevealed(state: WallRoundState, groupId: string): boolean {
  if (state.stage !== 'naming' && state.stage !== 'done') return false
  const index = state.namingOrder.indexOf(groupId)
  if (index === -1) return false
  return index < state.namingIndex || (index === state.namingIndex && state.namingRevealed)
}

/** Lives left, or null while wrong attempts are still free. */
export function livesLeft(state: WallRoundState): number | null {
  if (!wallLivesActive(state.solved.length)) return null
  return Math.max(0, WALL_LIVES - state.strikes)
}

/** Tiles not yet locked into a resolved row, in board order. */
export function looseTiles(state: WallRoundState): WallTile[] {
  const locked = new Set(state.solved.flatMap((group) => group.tileIds))
  return state.tiles.filter((tile) => !locked.has(tile.id))
}

/**
 * The groups the team never resolved, in naming order, each with its tiles -
 * what the board becomes when the host shows the solution of a failed wall.
 * Derived rather than pushed into `solved`, because `solved` is what the wall
 * scores on and being shown the answer earns nothing.
 */
export function unresolvedRows(state: WallRoundState): SolvedGroup[] {
  const solvedIds = new Set(state.solved.map((group) => group.groupId))
  return state.namingOrder
    .filter((id) => !solvedIds.has(id))
    .map((groupId) => ({
      groupId,
      tileIds: state.tiles.filter((tile) => tile.groupId === groupId).map((tile) => tile.id),
    }))
}

export type WallResult = {
  state: WallRoundState
  award?: { team: TeamIndex; points: number }
}

/**
 * Ends the solving stage. The naming order is settled here whichever way the
 * wall ended: groups the team resolved, in the order they got them, then
 * whatever was left over.
 *
 * A team that finished has nothing left to be shown, so they go straight to
 * naming. A wall that stopped on the clock or the lives stops on `failed`
 * instead, one host press short of it.
 */
function stopWall(state: WallRoundState, failed: boolean): WallRoundState {
  const solvedIds = state.solved.map((group) => group.groupId)
  const remaining = [...new Set(state.tiles.map((tile) => tile.groupId))].filter(
    (id) => !solvedIds.includes(id),
  )
  return {
    ...state,
    selected: [],
    running: false,
    frozen: failed,
    stage: failed ? 'failed' : 'naming',
    namingOrder: [...solvedIds, ...remaining],
    namingIndex: 0,
    namingRevealed: false,
    namingResults: [],
  }
}

function checkSelection(state: WallRoundState): WallRoundState {
  const selectedTiles = state.selected
    .map((id) => state.tiles.find((tile) => tile.id === id))
    .filter((tile): tile is WallTile => tile !== undefined)

  const first = selectedTiles[0]
  const isGroup =
    selectedTiles.length === 4 && first !== undefined &&
    selectedTiles.every((tile) => tile.groupId === first.groupId)

  if (!isGroup) {
    // Wrong. Costs a life only once two groups are already resolved.
    const strikes = wallLivesActive(state.solved.length) ? state.strikes + 1 : state.strikes
    const spent = wallLivesActive(state.solved.length) && WALL_LIVES - strikes <= 0
    const next: WallRoundState = {
      ...state,
      selected: [],
      shakeToken: state.shakeToken + 1,
      // Named from the ids rather than from `selected`, which this same object
      // is clearing: what was rejected is these four, and the board shakes
      // exactly them.
      rejected: selectedTiles.map((tile) => tile.id),
      strikes,
    }
    return spent ? stopWall(next, true) : next
  }

  const group: SolvedGroup = {
    groupId: first.groupId,
    tileIds: selectedTiles.map((tile) => tile.id),
  }
  let solved = [...state.solved, group]

  // Three down means the fourth is settled - resolve it rather than making
  // the team click through a foregone conclusion.
  if (solved.length === 3) {
    const solvedIds = new Set(solved.map((entry) => entry.groupId))
    const lastId = state.tiles.map((tile) => tile.groupId).find((id) => !solvedIds.has(id))
    if (lastId !== undefined) {
      solved = [
        ...solved,
        {
          groupId: lastId,
          tileIds: state.tiles.filter((tile) => tile.groupId === lastId).map((tile) => tile.id),
        },
      ]
    }
  }

  const next: WallRoundState = { ...state, solved, selected: [] }
  return solved.length === 4 ? stopWall(next, false) : next
}

export function wallReducer(
  state: WallRoundState,
  action: MatchAction,
  game: GameFile,
): WallResult {
  switch (action.type) {
    case 'PICK_WALL': {
      if (state.stage !== 'picking') return { state }
      if (!WALL_GLYPHS.includes(action.glyph)) return { state }
      if (state.taken.includes(action.glyph)) return { state }
      const wall = game.rounds.walls[wallIndexForGlyph(action.glyph)]
      if (!wall) return { state }
      // The glyph picks the wall; it does not put it up. Nothing is on the
      // board and no clock is running until the host reveals it.
      return { state: { ...state, glyph: action.glyph, stage: 'ready' } }
    }

    case 'REVEAL_WALL': {
      if (state.stage !== 'ready') return { state }
      const wall = wallFor(state, game)
      if (!wall) return { state }
      // All sixteen at once - there is no reading a wall one tile at a time -
      // and the clock goes with them.
      return { state: { ...state, tiles: buildTiles(wall), stage: 'solving', running: true } }
    }

    case 'SELECT_TILE': {
      if (state.stage !== 'solving' || state.frozen) return { state }
      // Only the team whose wall this is may touch it - the same kind of rule
      // as "only the active team may buzz", and kept in the same place.
      if (action.team !== undefined && action.team !== state.team) return { state }
      const locked = new Set(state.solved.flatMap((group) => group.tileIds))
      if (locked.has(action.tileId)) return { state }

      if (state.selected.includes(action.tileId)) {
        return {
          state: {
            ...state,
            selected: state.selected.filter((id) => id !== action.tileId),
          },
        }
      }
      if (state.selected.length >= 4) return { state }

      // The clock has been running since the reveal; touching a tile only
      // ever adds to the selection.
      const selected = [...state.selected, action.tileId]
      const next: WallRoundState = { ...state, selected }
      return { state: selected.length === 4 ? checkSelection(next) : next }
    }

    case 'CLEAR_SELECTION':
      if (action.team !== undefined && action.team !== state.team) return { state }
      return { state: { ...state, selected: [] } }

    case 'TICK': {
      if (!state.running || state.secondsLeft <= 0) return { state }
      const secondsLeft = state.secondsLeft - 1
      if (secondsLeft > 0) return { state: { ...state, secondsLeft } }
      // Out of time: whatever was resolved stands, and the wall comes out.
      return { state: stopWall({ ...state, secondsLeft: 0 }, true) }
    }

    case 'SHOW_WALL_SOLUTION': {
      // Only a wall that stopped unfinished has anything to show, and showing
      // it gives away the groups, never the connections.
      if (state.stage !== 'failed') return { state }
      return { state: { ...state, solutionShown: true } }
    }

    case 'BEGIN_NAMING': {
      // The host decides when the room is done looking at the wall. Showing
      // the solution first is their option, not a requirement.
      if (state.stage !== 'failed') return { state }
      return { state: { ...state, stage: 'naming' } }
    }

    case 'REVEAL_CONNECTION': {
      if (state.stage !== 'naming' || state.namingRevealed) return { state }
      return { state: { ...state, namingRevealed: true } }
    }

    case 'NAME_VERDICT': {
      // The host marks what the room can see, so the verdict waits for the
      // reveal rather than skipping past a connection nobody has read out.
      if (state.stage !== 'naming' || !state.namingRevealed) return { state }
      const namingResults = [...state.namingResults, action.correct]
      const namingIndex = state.namingIndex + 1

      if (namingIndex < state.namingOrder.length) {
        return { state: { ...state, namingResults, namingIndex, namingRevealed: false } }
      }

      // Connections score whether or not the team resolved that group - only
      // the perfect-wall bonus requires all four groups, and wallScore owns it.
      const named = namingResults.filter(Boolean).length
      const points = wallScore({
        groupsSolved: state.solved.length,
        connectionsNamed: named,
      })

      return {
        state: {
          ...state,
          namingResults,
          namingIndex,
          stage: 'done',
          awarded: points,
        },
        award: { team: state.team, points },
      }
    }

    default:
      return { state }
  }
}
