import { puzzleFor } from '@/engine/machine/clueSet'
import { t } from '@/i18n'
import { answerCards, BONUS_POINTS, cluePoints, maxClues } from '@/engine/scoring'
import { answerClues } from '@/engine/schema'
import type { MatchState } from '@/engine/machine/types'
import type { HostControl } from '../HostBar'
import { signed, type Dispatch } from './controls'

/** Rounds 1 and 2, one table per stage of the question. */
export function clueSetControls(state: MatchState, dispatch: Dispatch): HostControl[] {
  const clueSet = state.clueSet
  const stage = clueSet?.stage
  if (!clueSet || !stage) return []

  /*
   * Only a music question grows playback buttons, so every other question's
   * bar is exactly the bar it always was. This is the one place the host's
   * controls open the game file to ask what kind of question is up - the
   * engine deliberately does not know, and `clueSet.audio` alone cannot say.
   */
  const puzzle =
    stage.kind === 'picking'
      ? undefined
      : puzzleFor(state.game, clueSet.round, stage.glyph)
  const isAudio = puzzle?.kind === 'audio'

  /*
   * Nothing stops a track while the question is being played. A clue runs
   * until another clue is asked for or the host moves the question on, because
   * a piece of music cut off mid-phrase sounds like a mistake in the room and
   * the host already decides when the next thing happens. The answer is the
   * exception, and its button is at the end of this table.
   */

  switch (stage.kind) {
    case 'picking':
      return [
        {
          id: 'pick-hint',
          label: t('control.pickGlyph'),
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
          label: stage.revealed === 0 ? t('control.revealFirst') : t('control.nextClue'),
          hotkey: ' ',
          tone: 'primary',
          disabled: stage.revealed >= limit,
          onPress: () => dispatch({ type: 'REVEAL_NEXT' }),
        },
        {
          id: 'buzz',
          label:
            clueSet.secondsLeft === 0
              ? t('control.outOfTime')
              : t('control.buzz', { points: signed(worth) }),
          hotkey: 'b',
          tone: 'good',
          disabled: stage.revealed === 0 || clueSet.secondsLeft === 0,
          onPress: () => dispatch({ type: 'BUZZ', team: clueSet.activeTeam }),
        },
        {
          id: 'wrong',
          label: t('control.pass'),
          hotkey: 'x',
          tone: 'danger',
          disabled: stage.revealed === 0,
          onPress: () => dispatch({ type: 'WRONG' }),
        },
      ]
    }

    case 'buzzed': {
      // One shot: the only stage that can hand out the question's points.
      const worth = cluePoints(clueSet.round, stage.revealed)
      return [
        {
          id: 'correct',
          label: t('control.correct', { points: signed(worth) }),
          hotkey: 'c',
          tone: 'good',
          onPress: () => dispatch({ type: 'CORRECT' }),
        },
        {
          id: 'wrong',
          label: t('control.wrong'),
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
      const next = clueSet.audio ? clueSet.audio.index + 1 : 0
      const played = next >= maxClues(clueSet.round)
      return [
        ...(isAudio
          ? [
              {
                id: 'play-audio',
                label: played ? t('control.allPlayed') : t('control.playClue', { n: next + 1 }),
                hotkey: 'a',
                disabled: played,
                onPress: () => dispatch({ type: 'PLAY_CLUE_AUDIO', index: next }),
              },
            ]
          : []),
        {
          id: 'bonus-correct',
          label: t('control.bonusCorrect', { points: signed(BONUS_POINTS) }),
          hotkey: 'c',
          tone: 'good',
          onPress: () => dispatch({ type: 'CORRECT' }),
        },
        {
          id: 'bonus-wrong',
          label: t('control.noBonus'),
          hotkey: 'x',
          tone: 'danger',
          onPress: () => dispatch({ type: 'WRONG' }),
        },
      ]
    }

    case 'answer': {
      /*
       * The answer is up and the captions with it, so the four pieces can be
       * played as what they were - the one question whose clues nobody could
       * look up afterwards. A button each, in board order, pressed in whatever
       * order the room asks for; Sequences carries one more than it revealed,
       * because its fourth is the card the team was being asked to name and
       * this is the first moment the room may hear it.
       */
      const cards = isAudio && puzzle ? answerClues(puzzle) : []
      const fourth = answerCards(clueSet.round) - 1
      return [
        ...cards.map((_, index) => ({
          id: `play-audio-${index}`,
          label:
            clueSet.round === 'sequences' && index === fourth
              ? t('control.playFourth')
              : t('control.playClue', { n: index + 1 }),
          hotkey: String(index + 1),
          onPress: () => dispatch({ type: 'PLAY_CLUE_AUDIO', index }),
        })),
        /*
         * The one stop in the game. Here the host is playing the board back to
         * a room that already knows the answer rather than running a question,
         * so how much of a track it hears is theirs to call. It keeps its
         * place on the bar the whole time, greyed while nothing is sounding,
         * rather than appearing under the hand mid-press.
         */
        ...(isAudio
          ? [
              {
                id: 'stop-audio',
                label: t('control.stopMusic'),
                hotkey: 's',
                disabled: !clueSet.audio,
                onPress: () => dispatch({ type: 'STOP_CLUE_AUDIO' }),
              },
            ]
          : []),
        {
          id: 'next',
          label: t('control.nextQuestion'),
          hotkey: ' ',
          tone: 'primary' as const,
          onPress: () => dispatch({ type: 'NEXT_QUESTION' }),
        },
      ]
    }
  }
}
