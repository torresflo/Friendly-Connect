import { puzzleFor } from '@/engine/machine/clueSet'
import { BONUS_POINTS, cluePoints, maxClues } from '@/engine/scoring'
import type { MatchState } from '@/engine/machine/types'
import type { HostControl } from '../HostBar'
import { signed, type Dispatch } from './controls'

/** Rounds 1 and 2, one table per stage of the question. */
export function clueSetControls(state: MatchState, dispatch: Dispatch): HostControl[] {
  const clueSet = state.clueSet
  const stage = clueSet?.stage
  if (!clueSet || !stage) return []

  /*
   * Only a music question grows the two playback buttons, so every other
   * question's bar is exactly the bar it always was. This is the one place the
   * host's controls open the game file to ask what kind of question is up - the
   * engine deliberately does not know, and `clueSet.audio` alone cannot say.
   */
  const puzzle =
    stage.kind === 'picking'
      ? undefined
      : puzzleFor(state.game, clueSet.round, stage.glyph)
  const isAudio = puzzle?.kind === 'audio'
  const sounding = isAudio && clueSet.audio?.playing === true

  /** Cutting a track short is how the host decides how much of it is heard. */
  const stopAudio: HostControl = {
    id: 'stop-audio',
    label: 'Stop the music',
    hotkey: 's',
    onPress: () => dispatch({ type: 'STOP_CLUE_AUDIO' }),
  }

  switch (stage.kind) {
    case 'picking':
      return [
        {
          id: 'pick-hint',
          label: 'Pick a hieroglyph (1-6)',
          onPress: () => {},
          disabled: true,
        },
      ]

    case 'revealing': {
      const limit = maxClues(clueSet.round)
      const worth = cluePoints(clueSet.round, Math.max(stage.revealed, 1))
      return [
        {
          id: 'reveal',
          label: stage.revealed === 0 ? 'Reveal first clue' : 'Next clue',
          hotkey: ' ',
          tone: 'primary',
          disabled: stage.revealed >= limit,
          onPress: () => dispatch({ type: 'REVEAL_NEXT' }),
        },
        {
          id: 'buzz',
          label: clueSet.secondsLeft === 0 ? 'Out of time' : `Buzz (${signed(worth)})`,
          hotkey: 'b',
          tone: 'good',
          disabled: stage.revealed === 0 || clueSet.secondsLeft === 0,
          onPress: () => dispatch({ type: 'BUZZ', team: clueSet.activeTeam }),
        },
        {
          id: 'wrong',
          label: 'Out of time / pass',
          hotkey: 'x',
          tone: 'danger',
          disabled: stage.revealed === 0,
          onPress: () => dispatch({ type: 'WRONG' }),
        },
        // Revealing the next clue already cuts the one before it, so this is
        // only for the last clue on the board - and for a track the host has
        // heard enough of before they are ready to move on.
        ...(sounding ? [stopAudio] : []),
      ]
    }

    case 'buzzed': {
      // One shot: the only stage that can hand out the question's points.
      const worth = cluePoints(clueSet.round, stage.revealed)
      return [
        {
          id: 'correct',
          label: `Correct (${signed(worth)})`,
          hotkey: 'c',
          tone: 'good',
          onPress: () => dispatch({ type: 'CORRECT' }),
        },
        {
          id: 'wrong',
          label: 'Wrong',
          hotkey: 'x',
          tone: 'danger',
          onPress: () => dispatch({ type: 'WRONG' }),
        },
      ]
    }

    case 'bonus': {
      /*
       * The whole board went up with the pass, so there is nothing left to
       * reveal - and on a music question that would leave the opposition
       * deciding on clues nobody ever heard. These walk through the ones the
       * board has just shown for the first time, each played for as long as
       * the host lets it run. The clues the active team heard are behind the
       * cursor and cannot be reached: the opposition was in the room for them.
       */
      const replay = clueSet.audio ? clueSet.audio.index + 1 : 0
      const played = replay >= maxClues(clueSet.round)
      const audioControls: HostControl[] = isAudio
        ? [
            {
              id: 'play-audio',
              label: played ? 'All clues played' : `Play clue ${replay + 1}`,
              hotkey: 'a',
              disabled: played,
              onPress: () => dispatch({ type: 'PLAY_CLUE_AUDIO' }),
            },
            { ...stopAudio, disabled: !sounding },
          ]
        : []
      return [
        ...audioControls,
        {
          id: 'bonus-correct',
          label: `Bonus correct (${signed(BONUS_POINTS)})`,
          hotkey: 'c',
          tone: 'good',
          onPress: () => dispatch({ type: 'CORRECT' }),
        },
        {
          id: 'bonus-wrong',
          label: 'No bonus',
          hotkey: 'x',
          tone: 'danger',
          onPress: () => dispatch({ type: 'WRONG' }),
        },
      ]
    }

    case 'answer':
      return [
        {
          id: 'next',
          label: 'Next question',
          hotkey: ' ',
          tone: 'primary',
          onPress: () => dispatch({ type: 'NEXT_QUESTION' }),
        },
      ]
  }
}
