import { TIEBREAK_CORRECT, TIEBREAK_INCORRECT } from '../scoring'
import type { GameFile, Tiebreak } from '../schema'
import type { MatchAction, TeamIndex, TiebreakState } from './types'

/**
 * Sudden death. A match that ends level does not end: one spare Missing Vowels
 * clue, with a category of its own, decides it.
 *
 *   category -> playing -> buzzed -> done
 *
 * One buzz is the whole round. The scores are level by definition when the
 * clue goes up, so the round-4 point either way settles it: answer correctly
 * and you are one ahead, answer wrongly and you are one behind and the other
 * team has won without saying a word. There is no pass, no second buzz and
 * nothing to lock out - a team gets at most one answer because one answer is
 * all it takes.
 *
 * The two other things that keep it decisive: there is no clock, so it cannot
 * run out with the match still level; and the answer is never on the board
 * while the clue is live, because putting it up would end the contest.
 */

export function initTiebreak(): TiebreakState {
  return { stage: 'category', buzzed: null }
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
      return { state: { ...state, stage: 'buzzed', buzzed: action.team } }
    }

    case 'VOWELS_VERDICT': {
      if (state.stage !== 'buzzed' || state.buzzed === null) return { state }
      const team = state.buzzed

      // Both verdicts end the round. The award goes to the team that buzzed
      // either way - a point for taking it, a point off for missing it, which
      // leaves the other team a point clear and so the winner.
      return {
        state: { stage: 'done', buzzed: null },
        award: {
          team,
          points: action.correct ? TIEBREAK_CORRECT : TIEBREAK_INCORRECT,
        },
      }
    }

    default:
      return { state }
  }
}
