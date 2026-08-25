import type { MatchState } from '@/engine/machine/types'
import type { HostControl } from '../HostBar'
import type { Dispatch } from './controls'

/** Round 3, one table per stage of the wall. */
export function wallControls(state: MatchState, dispatch: Dispatch): HostControl[] {
  const wall = state.wall
  if (!wall) return []

  if (wall.stage === 'picking') {
    return [{ id: 'pick-hint', label: 'Pick a wall (1-2)', disabled: true, onPress: () => {} }]
  }

  if (wall.stage === 'ready') {
    return [
      {
        id: 'reveal-wall',
        label: 'Reveal the wall',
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
        label: 'Clear selection',
        hotkey: 'x',
        disabled: wall.selected.length === 0,
        onPress: () => dispatch({ type: 'CLEAR_SELECTION' }),
      },
    ]
  }

  if (wall.stage === 'failed') {
    const naming: HostControl = {
      id: 'begin-naming',
      label: 'Ask for the connections',
      hotkey: wall.solutionShown ? ' ' : 'n',
      tone: wall.solutionShown ? 'primary' : 'plain',
      onPress: () => dispatch({ type: 'BEGIN_NAMING' }),
    }
    if (wall.solutionShown) return [naming]
    return [
      {
        id: 'show-solution',
        label: 'Show the solved wall',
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
          label: `Show connection ${wall.namingIndex + 1}`,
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
        label: 'Connection correct (+1)',
        hotkey: 'c',
        tone: 'good',
        onPress: () => dispatch({ type: 'NAME_VERDICT', correct: true }),
      },
      {
        id: 'named-no',
        label: 'Not quite',
        hotkey: 'x',
        tone: 'danger',
        onPress: () => dispatch({ type: 'NAME_VERDICT', correct: false }),
      },
    ]
  }

  return [
    {
      id: 'next-wall',
      label: wall.team === 0 ? 'Second wall' : 'On to Missing Vowels',
      hotkey: ' ',
      tone: 'primary',
      onPress: () => dispatch({ type: 'NEXT_WALL' }),
    },
  ]
}
