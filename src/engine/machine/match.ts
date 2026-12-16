import {
  CLUE_SET_SECONDS,
  MISSING_VOWELS_SECONDS,
  WALL_SECONDS,
} from '../scoring'
import type { GameFile } from '../schema'
import { clueSetReducer, initClueSet } from './clueSet'
import { initVowels, vowelsReducer } from './missingVowels'
import { initTiebreak, tiebreakClue, tiebreakReducer } from './tiebreak'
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

/**
 * Everything that belongs to one round, cleared. Whatever comes next fills in
 * its own slot; every other one has to go, or a snapshot of the round just
 * finished would still be hanging off the state the next screen renders.
 */
const NO_ROUND = {
  intro: null,
  clueSet: null,
  wall: null,
  vowels: null,
  tiebreak: null,
  // A pause belongs to the clock it stopped, so it goes with the round.
  paused: false,
} as const

/**
 * What still works during a pause: lifting it, and the host putting things
 * right. Everything else is play, and a paused match is not being played - a
 * buzz or a tile that landed while the clock was held would be free time.
 */
const ALLOWED_WHILE_PAUSED: ReadonlySet<MatchAction['type']> = new Set([
  'SET_PAUSED',
  'ADJUST_SCORE',
  'SET_TEAM_NAME',
  'SET_TEST_MODE',
  'GO_TO_ROUND',
] as const)

export function initMatch(
  game: GameFile,
  settings: Partial<MatchSettings> = {},
  teamNames: readonly [string, string] = ['Team A', 'Team B'],
): MatchState {
  return {
    game,
    settings: { ...DEFAULT_SETTINGS, ...settings },
    teams: [
      { name: teamNames[0], score: 0 },
      { name: teamNames[1], score: 0 },
    ],
    phase: 'setup',
    ...NO_ROUND,
    testMode: false,
    setupFirst: 0,
  }
}

function addScore(state: MatchState, team: TeamIndex, points: number): MatchState {
  if (points === 0) return state
  const teams = [...state.teams] as [MatchState['teams'][0], MatchState['teams'][1]]
  const current = teams[team]
  teams[team] = { ...current, score: current.score + points }
  return { ...state, teams }
}

/**
 * Puts a round's title card up, holding whose turn it will be until the host
 * has finished explaining and presses on. Every round is reached through one
 * of these in a real match; the test-mode jumper is the one thing that is not.
 */
export function enterIntro(state: MatchState, round: RoundId, firstTeam: TeamIndex): MatchState {
  return { ...state, ...NO_ROUND, phase: 'intro', intro: { round, firstTeam } }
}

const otherTeam = (team: TeamIndex): TeamIndex => (team === 0 ? 1 : 0)

/**
 * Which team opens a round, given the team picked on the setup screen.
 *
 * The starting team opens Connections and plays the first wall; the other team
 * opens Sequences. Missing Vowels is on the buzzer, so nobody opens it.
 */
export function firstTeamFor(round: RoundId, starter: TeamIndex): TeamIndex {
  return round === 'sequences' ? otherTeam(starter) : starter
}

/** Whether the wall on the board is the first of round 3's two turns. */
export function isFirstWall(state: MatchState): boolean {
  return state.wall !== null && state.wall.team === state.setupFirst
}

/** Sets up whichever round comes after the current one. */
export function enterRound(state: MatchState, round: RoundId, firstTeam: TeamIndex): MatchState {
  switch (round) {
    case 'connections':
    case 'sequences':
      return {
        ...state,
        ...NO_ROUND,
        phase: round,
        clueSet: initClueSet(round, firstTeam, state.settings.clueSetSeconds),
      }
    case 'wall':
      // `firstTeam` says whose turn it is, not which wall they get - the team
      // picks that. A real match starts with the setup screen's pick; test
      // mode uses this to open the second team's turn without playing the first.
      return {
        ...state,
        ...NO_ROUND,
        phase: 'wall',
        wall: initWall(firstTeam, state.settings.wallSeconds),
      }
    case 'missingVowels':
      return {
        ...state,
        ...NO_ROUND,
        phase: 'missingVowels',
        vowels: initVowels(state.settings.missingVowelsSeconds),
      }
  }
}

/**
 * Whether the match has to go to sudden death rather than to the final scores.
 *
 * Both halves are needed: the scores must be level, and the game must actually
 * carry the spare clue. A game written before sudden death existed has none, and
 * a tie in one simply stands - there is nothing to play.
 */
function needsTiebreak(state: MatchState): boolean {
  return matchResult(state).tie && tiebreakClue(state.game) !== undefined
}

/**
 * Whether the live round's clock is on, paused or not. This is what there is
 * to pause; whether it is actually counting is `clockOn(state) && !state.paused`.
 */
export function clockOn(state: MatchState): boolean {
  return state.clueSet?.running || state.wall?.running || state.vowels?.running || false
}

function nextRoundAfter(phase: MatchState['phase']): RoundId | 'final' {
  const index = ROUND_ORDER.indexOf(phase as RoundId)
  if (index === -1 || index === ROUND_ORDER.length - 1) return 'final'
  return ROUND_ORDER[index + 1] as RoundId
}

export function matchReducer(state: MatchState, action: MatchAction): MatchState {
  if (state.paused && !ALLOWED_WHILE_PAUSED.has(action.type)) return state

  switch (action.type) {
    case 'SET_PAUSED':
      if (action.paused && !clockOn(state)) return state
      return { ...state, paused: action.paused }

    case 'SET_TEAM_NAME': {
      const teams = [...state.teams] as MatchState['teams']
      const current = teams[action.team]
      teams[action.team] = { ...current, name: action.name }
      return { ...state, teams }
    }

    case 'SET_FIRST_TEAM':
      return { ...state, setupFirst: action.team }

    case 'SET_SETTINGS':
      return { ...state, settings: { ...state.settings, ...action.settings } }

    case 'START_MATCH':
      // The pick is kept: it decides who opens Connections and the wall.
      return enterIntro({ ...state, setupFirst: action.firstTeam }, 'connections', action.firstTeam)

    case 'ADJUST_SCORE':
      return addScore(state, action.team, action.delta)

    case 'SET_TEST_MODE':
      return { ...state, testMode: action.enabled }

    case 'GO_TO_ROUND': {
      // Out-of-order navigation is the one thing test mode unlocks in the
      // engine, so the guard lives here rather than in whichever screen
      // happens to offer the button.
      if (!state.testMode) return state
      // Straight into the round, past its title card. The card is part of the
      // running order and this button exists to leave the running order.
      return enterRound(
        state,
        action.round,
        action.firstTeam ?? firstTeamFor(action.round, state.setupFirst),
      )
    }

    case 'NEXT_ROUND': {
      // A title card is left by playing the round it introduces. It is the same
      // action because it is the same move: on to the next thing.
      if (state.phase === 'intro' && state.intro !== null) {
        return enterRound(state, state.intro.round, state.intro.firstTeam)
      }
      const next = nextRoundAfter(state.phase)
      if (next === 'final') {
        // A level match does not reach the final scores: it goes to the spare
        // clue first. `phase` is checked so the tiebreak itself cannot send the
        // match back into another one - by then it has produced a winner, and
        // if the host somehow left it level, a second attempt would be a loop.
        if (state.phase !== 'tiebreak' && needsTiebreak(state)) {
          return { ...state, ...NO_ROUND, phase: 'tiebreak', tiebreak: initTiebreak() }
        }
        return { ...state, ...NO_ROUND, phase: 'final' }
      }
      // Worked out here, at the end of the round before, and carried by the
      // card that comes next.
      return enterIntro(state, next, firstTeamFor(next, state.setupFirst))
    }

    case 'NEXT_WALL': {
      if (state.phase !== 'wall' || state.wall === null) return state
      if (isFirstWall(state)) {
        // Whatever the first team took is off the board for the second.
        const taken = state.wall.glyph === null ? [] : [state.wall.glyph]
        return {
          ...state,
          wall: initWall(otherTeam(state.wall.team), state.settings.wallSeconds, taken),
        }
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

  if (state.tiebreak !== null && state.phase === 'tiebreak') {
    // No clock, so nothing to hand it: the tiebreak needs no game file either -
    // it holds an index into nothing, and the one clue is looked up for display.
    const result = tiebreakReducer(state.tiebreak, action)
    let next: MatchState = { ...state, tiebreak: result.state }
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
