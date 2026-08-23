import { MISSING_VOWELS_CORRECT, MISSING_VOWELS_INCORRECT } from '../scoring'
import type { GameFile, MissingVowelsGroup, MissingVowelsItem } from '../schema'
import type { MatchAction, TeamIndex, VowelsState } from './types'

/**
 * Round 4, Missing Vowels. A buzzer round played against one clock for the
 * whole round.
 *
 *   category -> playing -> buzzed -> revealed -> playing ... -> done
 *
 * A correct answer scores a point; a wrong one loses a point and hands the
 * clue to the other team. If both teams have missed it, the answer is shown
 * and play moves on. When the clock expires the round is over, whatever is
 * left unplayed.
 */

export function initVowels(seconds: number): VowelsState {
  return {
    groupIndex: 0,
    itemIndex: 0,
    secondsLeft: seconds,
    running: false,
    stage: 'category',
    buzzed: null,
    lockedOut: [],
    timedOut: false,
  }
}

export function currentGroup(game: GameFile, state: VowelsState): MissingVowelsGroup | undefined {
  return game.rounds.missingVowels[state.groupIndex]
}

export function currentItem(game: GameFile, state: VowelsState): MissingVowelsItem | undefined {
  return currentGroup(game, state)?.items[state.itemIndex]
}

/** How many clues have been played, for a "3 of 16" style readout. */
export function clueNumber(game: GameFile, state: VowelsState): number {
  let n = 0
  for (let g = 0; g < state.groupIndex; g++) {
    n += game.rounds.missingVowels[g]?.items.length ?? 0
  }
  return n + state.itemIndex + 1
}

export function totalClues(game: GameFile): number {
  return game.rounds.missingVowels.reduce((sum, group) => sum + group.items.length, 0)
}

export type VowelsResult = {
  state: VowelsState
  award?: { team: TeamIndex; points: number }
  roundComplete?: boolean
}

/** Moves to the next clue, rolling into the next category or ending the round. */
function advance(game: GameFile, state: VowelsState): VowelsState {
  const group = currentGroup(game, state)
  const lastInGroup = group === undefined || state.itemIndex + 1 >= group.items.length

  if (!lastInGroup) {
    return {
      ...state,
      itemIndex: state.itemIndex + 1,
      stage: 'playing',
      running: true,
      buzzed: null,
      lockedOut: [],
    }
  }

  const nextGroupIndex = state.groupIndex + 1
  if (nextGroupIndex >= game.rounds.missingVowels.length) {
    return { ...state, stage: 'done', running: false, buzzed: null, lockedOut: [] }
  }

  return {
    ...state,
    groupIndex: nextGroupIndex,
    itemIndex: 0,
    // Pause on the category card so the host can read it out.
    stage: 'category',
    running: false,
    buzzed: null,
    lockedOut: [],
  }
}

export function vowelsReducer(
  state: VowelsState,
  action: MatchAction,
  game: GameFile,
): VowelsResult {
  switch (action.type) {
    case 'START_CATEGORY': {
      if (state.stage !== 'category') return { state }
      return { state: { ...state, stage: 'playing', running: true } }
    }

    case 'TICK': {
      if (!state.running || state.secondsLeft <= 0) return { state }
      const secondsLeft = state.secondsLeft - 1
      if (secondsLeft > 0) return { state: { ...state, secondsLeft } }
      return {
        state: { ...state, secondsLeft: 0, running: false, stage: 'done', timedOut: true },
        roundComplete: true,
      }
    }

    case 'TOGGLE_TIMER': {
      if (state.stage !== 'playing' || state.secondsLeft <= 0) return { state }
      return { state: { ...state, running: !state.running } }
    }

    case 'BUZZ': {
      if (state.stage !== 'playing') return { state }
      if (state.lockedOut.includes(action.team)) return { state }
      // The clock stops while the host adjudicates.
      return { state: { ...state, stage: 'buzzed', running: false, buzzed: action.team } }
    }

    case 'VOWELS_VERDICT': {
      if (state.stage !== 'buzzed' || state.buzzed === null) return { state }
      const team = state.buzzed

      if (action.correct) {
        return {
          state: { ...state, stage: 'revealed', running: false, buzzed: null },
          award: { team, points: MISSING_VOWELS_CORRECT },
        }
      }

      const lockedOut = [...state.lockedOut, team]
      const bothOut = lockedOut.length >= 2
      return {
        state: {
          ...state,
          // If the other team is also out, nobody gets it - show the answer.
          stage: bothOut ? 'revealed' : 'playing',
          running: !bothOut,
          buzzed: null,
          lockedOut,
        },
        award: { team, points: MISSING_VOWELS_INCORRECT },
      }
    }

    case 'NEXT_CLUE': {
      // Also lets the host skip a clue nobody buzzed on.
      if (state.stage !== 'revealed' && state.stage !== 'playing') return { state }
      const next = advance(game, state)
      return { state: next, roundComplete: next.stage === 'done' }
    }

    default:
      return { state }
  }
}
