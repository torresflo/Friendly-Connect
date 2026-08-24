import type { GlyphId } from '../glyphs'
import { GLYPH_IDS } from '../glyphs'
import { BONUS_POINTS, cluePoints, maxClues } from '../scoring'
import type { ConnectionPuzzle, GameFile, SequencePuzzle } from '../schema'
import type { ClueSetState, MatchAction, TeamIndex } from './types'

/**
 * Rounds 1 and 2. Connections and Sequences differ only in how many clues go
 * on the board (4 vs 3) and their point tables, so they run on one machine.
 *
 *   picking -> revealing -> buzzed -> [bonus] -> answer -> picking
 *
 * Six puzzles, three per team, turns alternating. The clock starts on the
 * first clue and the team's chance ends with it: once the time is gone there
 * is no buzz to be had, and all the host can do is put the rest of the board
 * up and hand the question to the opposition.
 *
 * Points can only be given at the buzz. The active team buzzes once, which
 * freezes the clock and the question's value at however many clues are up;
 * there is no second buzz. A wrong answer puts every clue on the board and
 * hands the opposition its one shot at the bonus point.
 */

export type ClueSetRound = 'connections' | 'sequences'

export function initClueSet(
  round: ClueSetRound,
  firstTeam: TeamIndex,
  seconds: number,
): ClueSetState {
  return {
    round,
    activeTeam: firstTeam,
    taken: [],
    secondsLeft: seconds,
    running: false,
    stage: { kind: 'picking' },
  }
}

export function puzzleFor(
  game: GameFile,
  round: ClueSetRound,
  glyph: GlyphId,
): ConnectionPuzzle | SequencePuzzle | undefined {
  const list =
    round === 'connections'
      ? (game.rounds.connections as (ConnectionPuzzle | SequencePuzzle)[])
      : (game.rounds.sequences as (ConnectionPuzzle | SequencePuzzle)[])
  return list.find((puzzle) => puzzle.glyph === glyph)
}

/** Hieroglyphs still available to pick. */
export function remainingGlyphs(state: ClueSetState): GlyphId[] {
  return GLYPH_IDS.filter((glyph) => !state.taken.includes(glyph))
}

/** True once all six puzzles have been played. */
export function isRoundOver(state: ClueSetState): boolean {
  return state.taken.length >= GLYPH_IDS.length && state.stage.kind === 'picking'
}

export type ClueSetResult = {
  state: ClueSetState
  /** Points to add, applied by the match reducer so scoring stays in one place. */
  award?: { team: TeamIndex; points: number }
  /** Set when the last puzzle has been played out. */
  roundComplete?: boolean
}

export function clueSetReducer(
  state: ClueSetState,
  action: MatchAction,
  seconds: number,
): ClueSetResult {
  const other = (team: TeamIndex): TeamIndex => (team === 0 ? 1 : 0)
  const stage = state.stage

  switch (action.type) {
    case 'PICK_GLYPH': {
      if (stage.kind !== 'picking') return { state }
      if (state.taken.includes(action.glyph)) return { state }
      return {
        state: {
          ...state,
          taken: [...state.taken, action.glyph],
          secondsLeft: seconds,
          running: false,
          stage: { kind: 'revealing', glyph: action.glyph, revealed: 0 },
        },
      }
    }

    case 'REVEAL_NEXT': {
      if (stage.kind !== 'revealing') return { state }
      const limit = maxClues(state.round)
      if (stage.revealed >= limit) return { state }
      const revealed = stage.revealed + 1
      return {
        state: {
          ...state,
          // The clock starts with the first clue, not with the pick.
          running: true,
          stage: { ...stage, revealed },
        },
      }
    }

    case 'BUZZ': {
      // One shot: only the team whose question this is, only while clues are
      // on the board, only before anyone has buzzed - and only while there is
      // time left. The clock running out ends the team's chance at it.
      if (stage.kind !== 'revealing' || stage.revealed === 0) return { state }
      if (state.secondsLeft <= 0) return { state }
      if (action.team !== state.activeTeam) return { state }
      return {
        state: {
          ...state,
          running: false,
          stage: {
            kind: 'buzzed',
            glyph: stage.glyph,
            revealed: stage.revealed,
            team: action.team,
          },
        },
      }
    }

    case 'TICK': {
      if (!state.running || state.secondsLeft <= 0) return { state }
      const secondsLeft = state.secondsLeft - 1
      return {
        state: { ...state, secondsLeft, running: secondsLeft > 0 },
      }
    }

    case 'CORRECT': {
      if (stage.kind === 'buzzed') {
        // The value was fixed when they buzzed, not when the host ruled.
        const points = cluePoints(state.round, stage.revealed)
        return {
          state: {
            ...state,
            running: false,
            stage: {
              kind: 'answer',
              glyph: stage.glyph,
              revealed: stage.revealed,
              awarded: points,
              awardedTo: stage.team,
            },
          },
          award: { team: stage.team, points },
        }
      }
      if (stage.kind === 'bonus') {
        const team = other(state.activeTeam)
        return {
          state: {
            ...state,
            running: false,
            stage: {
              kind: 'answer',
              glyph: stage.glyph,
              revealed: stage.revealed,
              awarded: BONUS_POINTS,
              awardedTo: team,
            },
          },
          award: { team, points: BONUS_POINTS },
        }
      }
      return { state }
    }

    case 'WRONG': {
      // Either the buzz was wrong or the active team ran out of time. Both put
      // the whole board up and give the opposition its one shot at the bonus.
      if (stage.kind === 'revealing' || stage.kind === 'buzzed') {
        return {
          state: {
            ...state,
            running: false,
            stage: {
              kind: 'bonus',
              glyph: stage.glyph,
              revealed: maxClues(state.round),
            },
          },
        }
      }
      if (stage.kind === 'bonus') {
        return {
          state: {
            ...state,
            running: false,
            stage: {
              kind: 'answer',
              glyph: stage.glyph,
              revealed: stage.revealed,
              awarded: 0,
              awardedTo: null,
            },
          },
        }
      }
      return { state }
    }

    case 'NEXT_QUESTION': {
      if (stage.kind !== 'answer') return { state }
      const next: ClueSetState = {
        ...state,
        activeTeam: other(state.activeTeam),
        secondsLeft: seconds,
        running: false,
        stage: { kind: 'picking' },
      }
      return { state: next, roundComplete: isRoundOver(next) }
    }

    default:
      return { state }
  }
}
