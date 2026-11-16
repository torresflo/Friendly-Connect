import { t } from '@/i18n'
import { roundTitle } from '@/i18n/names'
import type { MatchState } from '@/engine/machine/types'
import type { HostControl } from '../HostBar'
import type { Dispatch } from './controls'

/**
 * The title card. One button, on Space where every "on with it" is, and it
 * names the round so the host can see at a glance what they are about to open.
 *
 * There is nothing to undo here and nothing to skip to: the card is the whole
 * phase, and the only thing that can happen next is the round starting.
 */
export function introControls(state: MatchState, dispatch: Dispatch): HostControl[] {
  const intro = state.intro
  if (!intro) return []

  return [
    {
      id: 'start-round',
      label: t('control.startRound', { round: roundTitle(intro.round) }),
      hotkey: ' ',
      tone: 'primary',
      onPress: () => dispatch({ type: 'NEXT_ROUND' }),
    },
  ]
}
