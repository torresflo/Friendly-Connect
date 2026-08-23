import { hashSeed, makeRng, shuffle } from '../rng'
import { WALL_LIVES, wallLivesActive, wallScore } from '../scoring'
import type { Wall } from '../schema'
import type { MatchAction, SolvedGroup, TeamIndex, WallRoundState, WallTile } from './types'

/**
 * Round 3, the Connecting Wall. Each team gets its own wall.
 *
 *   solving -> naming -> done
 *
 * While solving: pick four tiles and they are checked automatically. Wrong
 * attempts are free until two groups are resolved; after that the team has
 * three lives. Resolving the third group resolves the fourth for free.
 * The clock starts on the first tile touched and freezes the wall on expiry.
 *
 * Then naming: each group's connection is read out and the host marks it.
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

export function initWall(wall: Wall, team: TeamIndex, seconds: number): WallRoundState {
  return {
    team,
    tiles: buildTiles(wall),
    selected: [],
    solved: [],
    strikes: 0,
    secondsLeft: seconds,
    running: false,
    shakeToken: 0,
    frozen: false,
    stage: 'solving',
    namingOrder: [],
    namingIndex: 0,
    namingResults: [],
    awarded: null,
  }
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

export type WallResult = {
  state: WallRoundState
  award?: { team: TeamIndex; points: number }
}

/**
 * Ends the solving stage and sets up naming. The order is: groups the team
 * resolved, in the order they got them, then whatever was left over.
 */
function beginNaming(state: WallRoundState, frozen: boolean): WallRoundState {
  const solvedIds = state.solved.map((group) => group.groupId)
  const remaining = [...new Set(state.tiles.map((tile) => tile.groupId))].filter(
    (id) => !solvedIds.includes(id),
  )
  return {
    ...state,
    selected: [],
    running: false,
    frozen,
    stage: 'naming',
    namingOrder: [...solvedIds, ...remaining],
    namingIndex: 0,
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
      strikes,
    }
    return spent ? beginNaming(next, true) : next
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
  return solved.length === 4 ? beginNaming(next, false) : next
}

export function wallReducer(state: WallRoundState, action: MatchAction): WallResult {
  switch (action.type) {
    case 'SELECT_TILE': {
      if (state.stage !== 'solving' || state.frozen) return { state }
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

      const selected = [...state.selected, action.tileId]
      // The clock starts the moment the team first touches the wall.
      const started: WallRoundState = { ...state, selected, running: true }
      return { state: selected.length === 4 ? checkSelection(started) : started }
    }

    case 'CLEAR_SELECTION':
      return { state: { ...state, selected: [] } }

    case 'TICK': {
      if (!state.running || state.secondsLeft <= 0) return { state }
      const secondsLeft = state.secondsLeft - 1
      if (secondsLeft > 0) return { state: { ...state, secondsLeft } }
      // Out of time: whatever was resolved stands, and naming begins.
      return { state: beginNaming({ ...state, secondsLeft: 0 }, true) }
    }

    case 'TOGGLE_TIMER': {
      if (state.stage !== 'solving' || state.frozen || state.secondsLeft <= 0) return { state }
      return { state: { ...state, running: !state.running } }
    }

    case 'NAME_VERDICT': {
      if (state.stage !== 'naming') return { state }
      const namingResults = [...state.namingResults, action.correct]
      const namingIndex = state.namingIndex + 1

      if (namingIndex < state.namingOrder.length) {
        return { state: { ...state, namingResults, namingIndex } }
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
