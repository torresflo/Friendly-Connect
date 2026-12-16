import { MISSING_VOWELS_CORRECT, MISSING_VOWELS_INCORRECT } from '../scoring'
import type { GameFile, MissingVowelsGroup, MissingVowelsItem } from '../schema'
import type { MatchAction, TeamIndex, VowelsState } from './types'

/**
 * Round 4, Missing Vowels. A buzzer round played against one clock for the
 * whole round.
 *
 *   category -> playing -> buzzed -> revealed -> playing ... -> done
 *
 * The clock is the round. Once the host starts it, it never stops again - not
 * for a buzz, not for a category card, not while an answer is on screen. The
 * only thing that ends it is running out or playing every clue. (The host's
 * emergency pause is not the round's business: `match.ts` holds every action.)
 *
 * A correct answer scores a point. A wrong one loses a point and hands the
 * clue straight to the other team, who answer on the spot without buzzing.
 * That second team loses nothing if they miss too.
 * Once both teams have missed it - or the host skips it - the answer goes up,
 * and a second press moves play on.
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
    clueSeconds: 0,
  }
}

export function currentGroup(game: GameFile, state: VowelsState): MissingVowelsGroup | undefined {
  return game.rounds.missingVowels[state.groupIndex]
}

export function currentItem(game: GameFile, state: VowelsState): MissingVowelsItem | undefined {
  return currentGroup(game, state)?.items[state.itemIndex]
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
      buzzed: null,
      lockedOut: [],
      clueSeconds: 0,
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
    // A card so the host can read the category out - but the round clock
    // carries straight on through it.
    stage: 'category',
    buzzed: null,
    lockedOut: [],
    clueSeconds: 0,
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
      // The clue's own count runs only while it is up and unanswered: not on
      // a category card, and not once the answer is showing.
      const open = state.stage === 'playing' || state.stage === 'buzzed'
      const clueSeconds = open ? state.clueSeconds + 1 : state.clueSeconds
      if (secondsLeft > 0) return { state: { ...state, secondsLeft, clueSeconds } }
      return {
        state: {
          ...state,
          secondsLeft: 0,
          clueSeconds,
          running: false,
          stage: 'done',
          timedOut: true,
        },
        roundComplete: true,
      }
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
          state: { ...state, stage: 'revealed', buzzed: null },
          award: { team, points: MISSING_VOWELS_CORRECT },
        }
      }

      const lockedOut = [...state.lockedOut, team]
      const other = (team === 0 ? 1 : 0) as TeamIndex
      const bothOut = lockedOut.includes(other)
      return {
        state: {
          ...state,
          // The clue passes straight to the other team, who answer on the
          // spot - there is no second buzz. If they are out too, nobody gets
          // it and the answer goes up.
          stage: bothOut ? 'revealed' : 'buzzed',
          buzzed: bothOut ? null : other,
          lockedOut,
        },
        // Only the first miss costs a point; the second team answers free.
        ...(state.lockedOut.length === 0
          ? { award: { team, points: MISSING_VOWELS_INCORRECT } }
          : {}),
      }
    }

    case 'NEXT_CLUE': {
      // From 'playing' this is the host skipping a clue nobody has. The
      // answer still goes up first; a second press moves play on.
      if (state.stage === 'playing') {
        return { state: { ...state, stage: 'revealed', buzzed: null } }
      }
      if (state.stage !== 'revealed') return { state }
      const next = advance(game, state)
      return { state: next, roundComplete: next.stage === 'done' }
    }

    default:
      return { state }
  }
}
