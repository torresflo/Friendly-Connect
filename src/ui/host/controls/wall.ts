import { isFirstWall } from '@/engine/machine/match'
import type { MatchState } from '@/engine/machine/types'
import { t } from '@/i18n'
import type { HostControl } from '../HostBar'
import type { Dispatch } from './controls'

/** Round 3, one table per stage of the wall. */
export function wallControls(state: MatchState, dispatch: Dispatch): HostControl[] {
  const wall = state.wall
  if (!wall) return []

  if (wall.stage === 'picking') {
    return [{ id: 'pick-hint', label: t('control.pickWall'), disabled: true, onPress: () => {} }]
  }

  if (wall.stage === 'ready') {
    return [
      {
        id: 'reveal-wall',
        label: t('control.revealWall'),
        hotkey: ' ',
        tone: 'primary',
        onPress: () => dispatch({ type: 'REVEAL_WALL' }),
      },
    ]
  }

  if (wall.stage === 'solving') {
    return [
      {
        id: 'clear',
        label: t('control.clearSelection'),
        hotkey: 'x',
        disabled: wall.selected.length === 0,
        onPress: () => dispatch({ type: 'CLEAR_SELECTION' }),
      },
    ]
  }

  if (wall.stage === 'failed') {
    const naming: HostControl = {
      id: 'begin-naming',
      label: t('control.askConnections'),
      hotkey: wall.solutionShown ? ' ' : 'n',
      tone: wall.solutionShown ? 'primary' : 'plain',
      onPress: () => dispatch({ type: 'BEGIN_NAMING' }),
    }
    if (wall.solutionShown) return [naming]
    return [
      {
        id: 'show-solution',
        label: t('control.showSolution'),
        hotkey: ' ',
        tone: 'primary',
        onPress: () => dispatch({ type: 'SHOW_WALL_SOLUTION' }),
      },
      naming,
    ]
  }

  if (wall.stage === 'naming') {
    if (!wall.namingRevealed) {
      return [
        {
          id: 'reveal-connection',
          label: t('control.showConnection', { n: wall.namingIndex + 1 }),
          hotkey: ' ',
          tone: 'primary',
          onPress: () => dispatch({ type: 'REVEAL_CONNECTION' }),
        },
      ]
    }

    return [
      {
        id: 'named-yes',
        // `wallScore` scores a named connection as a flat +1, folded into its
        // `groups + named` sum rather than named as a constant of its own.
        label: t('control.connectionCorrect', { points: '+1' }),
        hotkey: 'c',
        tone: 'good',
        onPress: () => dispatch({ type: 'NAME_VERDICT', correct: true }),
      },
      {
        id: 'named-no',
        label: t('control.notQuite'),
        hotkey: 'x',
        tone: 'danger',
        onPress: () => dispatch({ type: 'NAME_VERDICT', correct: false }),
      },
    ]
  }

  return [
    {
      id: 'next-wall',
      label: isFirstWall(state) ? t('control.secondWall') : t('control.toVowels'),
      hotkey: ' ',
      tone: 'primary',
      onPress: () => dispatch({ type: 'NEXT_WALL' }),
    },
  ]
}
