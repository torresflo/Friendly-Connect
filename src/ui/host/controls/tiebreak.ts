import { t } from '@/i18n'
import { TIEBREAK_CORRECT, TIEBREAK_INCORRECT } from '@/engine/scoring'
import type { MatchState } from '@/engine/machine/types'
import type { HostControl } from '../HostBar'
import { signed, type Dispatch } from './controls'

/**
 * Sudden death, stage by stage. The same four keys round 4 uses - space, A, L,
 * C and X - because it is the same kind of clue and the host's hands are
 * already there.
 *
 * There is no "nobody has it" button. Skipping is what a round with sixteen
 * clues can afford; this one has to produce a winner, and it does that with the
 * first buzz - a verdict either way ends the match.
 */
export function tiebreakControls(state: MatchState, dispatch: Dispatch): HostControl[] {
  const tiebreak = state.tiebreak
  if (!tiebreak) return []
  const category = state.game.rounds.tiebreak?.category ?? ''

  switch (tiebreak.stage) {
    case 'category':
      return [
        {
          id: 'start',
          label: t('control.startCategory', { category }),
          hotkey: ' ',
          tone: 'primary',
          onPress: () => dispatch({ type: 'START_CATEGORY' }),
        },
      ]

    case 'playing':
      return [
        {
          id: 'buzz-a',
          label: t('control.teamBuzzes', { team: state.teams[0].name }),
          hotkey: 'a',
          onPress: () => dispatch({ type: 'BUZZ', team: 0 }),
        },
        {
          id: 'buzz-b',
          label: t('control.teamBuzzes', { team: state.teams[1].name }),
          hotkey: 'l',
          onPress: () => dispatch({ type: 'BUZZ', team: 1 }),
        },
      ]

    case 'buzzed':
      // Both of these end the match, and both say so: the scores are level, so
      // the point decides it whichever way it goes.
      return [
        {
          id: 'right',
          label: t('control.tiebreakCorrect', { points: signed(TIEBREAK_CORRECT) }),
          hotkey: 'c',
          tone: 'good',
          onPress: () => dispatch({ type: 'VOWELS_VERDICT', correct: true }),
        },
        {
          id: 'wrong',
          label: t('control.tiebreakWrong', { points: signed(TIEBREAK_INCORRECT) }),
          hotkey: 'x',
          tone: 'danger',
          onPress: () => dispatch({ type: 'VOWELS_VERDICT', correct: false }),
        },
      ]

    case 'done':
      return [
        {
          id: 'final',
          label: t('control.finalScores'),
          hotkey: ' ',
          tone: 'primary',
          onPress: () => dispatch({ type: 'NEXT_ROUND' }),
        },
      ]
  }
}
