import { currentGroup } from '@/engine/machine/missingVowels'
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
          label: `Start "${group?.category ?? ''}"`,
          hotkey: ' ',
          tone: 'primary',
          onPress: () => dispatch({ type: 'START_CATEGORY' }),
        },
      ]

    case 'playing':
      return [
        {
          id: 'buzz-a',
          label: `${state.teams[0].name} buzzes`,
          hotkey: 'a',
          disabled: vowels.lockedOut.includes(0),
          onPress: () => dispatch({ type: 'BUZZ', team: 0 }),
        },
        {
          id: 'buzz-b',
          label: `${state.teams[1].name} buzzes`,
          hotkey: 'l',
          disabled: vowels.lockedOut.includes(1),
          onPress: () => dispatch({ type: 'BUZZ', team: 1 }),
        },
        {
          id: 'skip',
          label: 'Nobody has it - show answer',
          hotkey: ' ',
          onPress: () => dispatch({ type: 'NEXT_CLUE' }),
        },
      ]

    case 'buzzed':
      return [
        {
          id: 'right',
          label: `Correct (${signed(MISSING_VOWELS_CORRECT)})`,
          hotkey: 'c',
          tone: 'good',
          onPress: () => dispatch({ type: 'VOWELS_VERDICT', correct: true }),
        },
        {
          id: 'wrong',
          label: `Wrong (${signed(MISSING_VOWELS_INCORRECT)})`,
          hotkey: 'x',
          tone: 'danger',
          onPress: () => dispatch({ type: 'VOWELS_VERDICT', correct: false }),
        },
      ]

    case 'revealed':
      return [
        {
          id: 'next',
          label: 'Next clue',
          hotkey: ' ',
          tone: 'primary',
          onPress: () => dispatch({ type: 'NEXT_CLUE' }),
        },
      ]

    case 'done':
      return [
        {
          id: 'final',
          label: 'Final scores',
          hotkey: ' ',
          tone: 'primary',
          onPress: () => dispatch({ type: 'NEXT_ROUND' }),
        },
      ]
  }
}
