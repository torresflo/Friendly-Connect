import type { GlyphId } from '../glyphs'
import { GLYPH_IDS } from '../glyphs'
import { answerCards, BONUS_POINTS, cluePoints, maxClues } from '../scoring'
import type { ClueSetPuzzle, GameFile } from '../schema'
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
    audio: null,
  }
}

export function puzzleFor(
  game: GameFile,
  round: ClueSetRound,
  glyph: GlyphId,
): ClueSetPuzzle | undefined {
  const list =
    round === 'connections'
      ? (game.rounds.connections as ClueSetPuzzle[])
      : (game.rounds.sequences as ClueSetPuzzle[])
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

/**
 * A clue starting to sound. Every start is a fresh `press`, so asking twice
 * for the clue already up is a different state and plays it again - which is
 * what the answer's buttons need and nothing before them ever asks for.
 */
function sounding(state: ClueSetState, index: number): ClueSetState['audio'] {
  return { index, playing: true, press: (state.audio?.press ?? 0) + 1 }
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
          audio: null,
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
          // The newest clue is the live one, whatever kind of clue it is. On a
          // music question that is what the room hears, and the one before it
          // stops; on a words question nothing reads this at all.
          audio: sounding(state, revealed - 1),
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
          // A buzz stops the room hearing anything: the team is answering.
          audio: null,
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
        state: {
          ...state,
          secondsLeft,
          running: secondsLeft > 0,
          /*
           * The clock closing the buzz also closes the clue: the team's chance
           * is over, so a track still sounding is playing to nobody who can
           * use it. The cursor stays where it is, playing false, exactly as
           * the pass leaves it - what the room has heard is what the pass may
           * not replay, and running out of time does not un-hear a clue.
           */
          audio:
            secondsLeft > 0 || !state.audio ? state.audio : { ...state.audio, playing: false },
        },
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
            audio: null,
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
            audio: null,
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
            /*
             * Nothing is sounding, but the index stays where the active team
             * left it, because that is what the room has already heard. The
             * pass is worth playing for the clues the board is about to show
             * for the first time, and replaying the earlier ones would only be
             * playing them a second time to the same room.
             */
            audio:
              stage.revealed > 0
                ? { index: stage.revealed - 1, playing: false, press: state.audio?.press ?? 0 }
                : null,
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
            audio: null,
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
        audio: null,
      }
      return { state: next, roundComplete: isRoundOver(next) }
    }

    case 'PLAY_CLUE_AUDIO': {
      /*
       * The two stretches with a full board and no reveal left to carry a
       * clue. Up to the buzz a clue sounds because it was revealed and the
       * host has "Next clue" for that; from the pass onwards a clue can only
       * be asked for by name, and each stage may ask for different ones.
       */
      if (stage.kind === 'bonus') {
        /*
         * Forward through the clues the pass has just put up, and never as far
         * as Sequences' fourth: that card is the answer, and the opposition is
         * still being asked for it. The cursor is where the active team left
         * off, so the clues the room has already heard are behind it and the
         * opposition, which sat through them, cannot be played them again.
         */
        if (action.index >= maxClues(state.round)) return { state }
        if (action.index <= (state.audio?.index ?? -1)) return { state }
        return { state: { ...state, audio: sounding(state, action.index) } }
      }
      if (stage.kind === 'answer') {
        /*
         * Any card, any order, as often as the host likes. The connection is
         * named and the captions are up, so the four pieces can finally be
         * played as what they were - the fourth among them, since on Sequences
         * that is the one the room never got to hear at all.
         */
        if (action.index < 0 || action.index >= answerCards(state.round)) return { state }
        return { state: { ...state, audio: sounding(state, action.index) } }
      }
      return { state }
    }

    case 'STOP_CLUE_AUDIO': {
      /*
       * Only once the answer is up, where the host is working through the
       * board rather than running a question: nothing else on the bar cuts a
       * track, because before this every clue is stopped by whatever the host
       * does next. Nothing is left behind - the answer plays in any order, so
       * there is no cursor for silence to keep a place in.
       */
      if (stage.kind !== 'answer') return { state }
      if (!state.audio) return { state }
      return { state: { ...state, audio: null } }
    }

    default:
      return { state }
  }
}
