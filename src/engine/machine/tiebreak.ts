import { TIEBREAK_POINTS } from '../scoring'
import type { GameFile, Tiebreak } from '../schema'
import type { MatchAction, TeamIndex, TiebreakState } from './types'

/**
 * Sudden death. A match that ends level does not end: one spare Missing Vowels
 * clue, with a category of its own, is played until a team takes it.
 *
 *   category -> playing -> buzzed -> done
 *                  ▲          │
 *                  └──────────┘  both teams missed - the clue reopens
 *
 * Three rules make it always produce a winner, which is the whole point of it:
 *
 *  - There is no clock. Every other round can run out; this one cannot, because
 *    running out would leave the match exactly as level as it started.
 *  - A miss costs nothing. Round 4 takes a point off, and here that would break
 *    the tie by penalty before the other team had even answered.
 *  - Nothing is ever revealed while it is live. The answer on the board would
 *    end the contest, so it goes up with the winner and not before.
 *
 * The first miss hands the clue straight to the other team, who answer on the
 * spot - the round-4 pass. If they miss it too, both are back in and the clue
 * is open again.
 */

export function initTiebreak(): TiebreakState {
  return { stage: 'category', buzzed: null, lockedOut: [] }
}

/** The clue itself, or undefined for a game written before sudden death. */
export function tiebreakClue(game: GameFile): Tiebreak | undefined {
  return game.rounds.tiebreak
}

export type TiebreakResult = {
  state: TiebreakState
  award?: { team: TeamIndex; points: number }
}

export function tiebreakReducer(state: TiebreakState, action: MatchAction): TiebreakResult {
  switch (action.type) {
    case 'START_CATEGORY': {
      if (state.stage !== 'category') return { state }
      return { state: { ...state, stage: 'playing' } }
    }

    case 'BUZZ': {
      if (state.stage !== 'playing') return { state }
      if (state.lockedOut.includes(action.team)) return { state }
      return { state: { ...state, stage: 'buzzed', buzzed: action.team } }
    }

    case 'VOWELS_VERDICT': {
      if (state.stage !== 'buzzed' || state.buzzed === null) return { state }
      const team = state.buzzed

      if (action.correct) {
        return {
          state: { stage: 'done', buzzed: null, lockedOut: [] },
          award: { team, points: TIEBREAK_POINTS },
        }
      }

      const other = (team === 0 ? 1 : 0) as TeamIndex
      if (state.lockedOut.includes(other)) {
        // Both have had it and neither took it. Nobody is out, because there is
        // no other clue to move on to and the match still needs a winner.
        return { state: { stage: 'playing', buzzed: null, lockedOut: [] } }
      }

      // Straight over to the other team, who answer without buzzing.
      return {
        state: { stage: 'buzzed', buzzed: other, lockedOut: [...state.lockedOut, team] },
      }
    }

    default:
      return { state }
  }
}
