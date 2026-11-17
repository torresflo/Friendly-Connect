import { currentGroup } from '@/engine/machine/missingVowels'
import { t } from '@/i18n'
import { MISSING_VOWELS_CORRECT, MISSING_VOWELS_INCORRECT } from '@/engine/scoring'
import type { MatchState } from '@/engine/machine/types'
import type { HostControl } from '../HostBar'
import { signed, type Dispatch } from './controls'

/** Round 4, one table per stage of the clue. */
export function vowelsControls(state: MatchState, dispatch: Dispatch): HostControl[] {
  const vowels = state.vowels
  if (!vowels) return []
  const group = currentGroup(state.game, vowels)

  switch (vowels.stage) {
    case 'category':
      return [
        {
          id: 'start',
          label: t('control.startCategory', { category: group?.category ?? '' }),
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
          disabled: vowels.lockedOut.includes(0),
          onPress: () => dispatch({ type: 'BUZZ', team: 0 }),
        },
        {
          id: 'buzz-b',
          label: t('control.teamBuzzes', { team: state.teams[1].name }),
          hotkey: 'l',
          disabled: vowels.lockedOut.includes(1),
          onPress: () => dispatch({ type: 'BUZZ', team: 1 }),
        },
        {
          id: 'skip',
          label: t('control.nobody'),
          hotkey: ' ',
          onPress: () => dispatch({ type: 'NEXT_CLUE' }),
        },
      ]

    case 'buzzed':
      return [
        {
          id: 'right',
          label: t('control.correct', { points: signed(MISSING_VOWELS_CORRECT) }),
          hotkey: 'c',
          tone: 'good',
          onPress: () => dispatch({ type: 'VOWELS_VERDICT', correct: true }),
        },
        {
          id: 'wrong',
          // Only the first miss costs a point; the second team answers free.
          label:
            vowels.lockedOut.length === 0
              ? t('control.wrongPoints', { points: signed(MISSING_VOWELS_INCORRECT) })
              : t('control.wrong'),
          hotkey: 'x',
          tone: 'danger',
          onPress: () => dispatch({ type: 'VOWELS_VERDICT', correct: false }),
        },
      ]

    case 'revealed':
      return [
        {
          id: 'next',
          label: t('control.nextClue'),
          hotkey: ' ',
          tone: 'primary',
          onPress: () => dispatch({ type: 'NEXT_CLUE' }),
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
