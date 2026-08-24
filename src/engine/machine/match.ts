import {
  CLUE_SET_SECONDS,
  MISSING_VOWELS_SECONDS,
  WALL_SECONDS,
} from '../scoring'
import type { GameFile } from '../schema'
import { clueSetReducer, initClueSet } from './clueSet'
import { initVowels, vowelsReducer } from './missingVowels'
import type {
  MatchAction,
  MatchSettings,
  MatchState,
  RoundId,
  TeamIndex,
} from './types'
import { initWall, wallReducer } from './wall'

/**
 * The root reducer. It owns team scores, round transitions and the settings,
 * and delegates everything else to the per-round machines. Sub-reducers never
 * touch scores directly - they return an `award` and this file applies it, so
 * every point in the match passes through one place.
 *
 * Nothing in engine/ may import React.
 */

export const DEFAULT_SETTINGS: MatchSettings = {
  clueSetSeconds: CLUE_SET_SECONDS,
  wallSeconds: WALL_SECONDS,
  missingVowelsSeconds: MISSING_VOWELS_SECONDS,
}

export const ROUND_ORDER: RoundId[] = ['connections', 'sequences', 'wall', 'missingVowels']

export const ROUND_TITLES: Record<RoundId, string> = {
  connections: 'Connections',
  sequences: 'Sequences',
  wall: 'Connecting Wall',
  missingVowels: 'Missing Vowels',
}

export function initMatch(game: GameFile, settings: Partial<MatchSettings> = {}): MatchState {
  return {
    game,
    settings: { ...DEFAULT_SETTINGS, ...settings },
    teams: [
      { name: 'Team A', score: 0 },
      { name: 'Team B', score: 0 },
    ],
    phase: 'setup',
    clueSet: null,
    wall: null,
    vowels: null,
    testMode: false,
  }
}

function addScore(state: MatchState, team: TeamIndex, points: number): MatchState {
  if (points === 0) return state
  const teams = [...state.teams] as [MatchState['teams'][0], MatchState['teams'][1]]
  const current = teams[team]
  teams[team] = { ...current, score: current.score + points }
  return { ...state, teams }
}

/** Sets up whichever round comes after the current one. */
export function enterRound(state: MatchState, round: RoundId, firstTeam: TeamIndex): MatchState {
  switch (round) {
    case 'connections':
    case 'sequences':
      return {
        ...state,
        phase: round,
        clueSet: initClueSet(round, firstTeam, state.settings.clueSetSeconds),
        wall: null,
        vowels: null,
      }
    case 'wall':
      // `firstTeam` says whose turn it is, not which wall they get - the team
      // picks that. A real match always starts at team 0; test mode uses this
      // to open the second team's turn without playing the first.
      return {
        ...state,
        phase: 'wall',
        clueSet: null,
        wall: initWall(firstTeam, state.settings.wallSeconds),
        vowels: null,
      }
    case 'missingVowels':
      return {
        ...state,
        phase: 'missingVowels',
        clueSet: null,
        wall: null,
        vowels: initVowels(state.settings.missingVowelsSeconds),
      }
  }
}

function nextRoundAfter(phase: MatchState['phase']): RoundId | 'final' {
  const index = ROUND_ORDER.indexOf(phase as RoundId)
  if (index === -1 || index === ROUND_ORDER.length - 1) return 'final'
  return ROUND_ORDER[index + 1] as RoundId
}

export function matchReducer(state: MatchState, action: MatchAction): MatchState {
  switch (action.type) {
    case 'SET_TEAM_NAME': {
      const teams = [...state.teams] as MatchState['teams']
      const current = teams[action.team]
      teams[action.team] = { ...current, name: action.name }
      return { ...state, teams }
    }

    case 'SET_SETTINGS':
      return { ...state, settings: { ...state.settings, ...action.settings } }

    case 'START_MATCH':
      return enterRound(state, 'connections', action.firstTeam)

    case 'ADJUST_SCORE':
      return addScore(state, action.team, action.delta)

    case 'SET_TEST_MODE':
      return { ...state, testMode: action.enabled }

    case 'GO_TO_ROUND': {
      // Out-of-order navigation is the one thing test mode unlocks in the
      // engine, so the guard lives here rather than in whichever screen
      // happens to offer the button.
      if (!state.testMode) return state
      return enterRound(state, action.round, action.firstTeam ?? 0)
    }

    case 'NEXT_ROUND': {
      const next = nextRoundAfter(state.phase)
      if (next === 'final') {
        return { ...state, phase: 'final', clueSet: null, wall: null, vowels: null }
      }
      // Sequences starts with whoever did not pick first in Connections; the
      // wall and vowels rounds do not have a picking team.
      const firstTeam: TeamIndex = state.phase === 'connections' ? 1 : 0
      return enterRound(state, next, firstTeam)
    }

    case 'NEXT_WALL': {
      if (state.phase !== 'wall' || state.wall === null) return state
      if (state.wall.team === 0) {
        // Whatever the first team took is off the board for the second.
        const taken = state.wall.glyph === null ? [] : [state.wall.glyph]
        return { ...state, wall: initWall(1, state.settings.wallSeconds, taken) }
      }
      return matchReducer(state, { type: 'NEXT_ROUND' })
    }

    default:
      break
  }

  /* ------------------------------------------- delegate to the live round */

  if (state.clueSet !== null && (state.phase === 'connections' || state.phase === 'sequences')) {
    const result = clueSetReducer(state.clueSet, action, state.settings.clueSetSeconds)
    let next: MatchState = { ...state, clueSet: result.state }
    if (result.award) next = addScore(next, result.award.team, result.award.points)
    if (result.roundComplete) next = matchReducer(next, { type: 'NEXT_ROUND' })
    return next
  }

  if (state.wall !== null && state.phase === 'wall') {
    const result = wallReducer(state.wall, action, state.game)
    let next: MatchState = { ...state, wall: result.state }
    if (result.award) next = addScore(next, result.award.team, result.award.points)
    return next
  }

  if (state.vowels !== null && state.phase === 'missingVowels') {
    const result = vowelsReducer(state.vowels, action, state.game)
    let next: MatchState = { ...state, vowels: result.state }
    if (result.award) next = addScore(next, result.award.team, result.award.points)
    return next
  }

  return state
}

/* ------------------------------------------------------------- readouts */

export type MatchResult = {
  winner: TeamIndex | null
  /** True when both teams finished level. */
  tie: boolean
}

export function matchResult(state: MatchState): MatchResult {
  const [a, b] = state.teams
  if (a.score === b.score) return { winner: null, tie: true }
  return { winner: a.score > b.score ? 0 : 1, tie: false }
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const minutes = Math.floor(safe / 60)
  const rest = safe % 60
  return `${minutes}:${String(rest).padStart(2, '0')}`
}
