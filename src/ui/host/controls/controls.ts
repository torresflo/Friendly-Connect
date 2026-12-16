import type { MatchAction, MatchState } from '@/engine/machine/types'
import type { HostControl } from '../HostBar'
import { clueSetControls } from './clueSet'
import { introControls } from './intro'
import { tiebreakControls } from './tiebreak'
import { vowelsControls } from './vowels'
import { wallControls } from './wall'

/**
 * What the host bar offers, for any state.
 *
 * These tables used to live inside the round components, published upwards
 * through a `setControls` prop. They came out when the board did: the board is
 * in the other window now and has no buttons at all, so the controls belong to
 * the host screen alone. Being plain functions of `(state, dispatch)` they are
 * also testable a stage at a time without rendering anything.
 */

export type Dispatch = (action: MatchAction) => void

/**
 * A point value as a button says it: "+5", "−1". The minus is the typographic
 * one, which is what the bar has always drawn. Exists so no label has to spell
 * a number out - every one of them comes from `scoring.ts`.
 */
export function signed(points: number): string {
  return points < 0 ? `−${Math.abs(points)}` : `+${points}`
}

export function controlsFor(state: MatchState, dispatch: Dispatch): HostControl[] {
  const controls = roundControls(state, dispatch)
  // The engine refuses all of these during a pause. They stay where they are,
  // greyed, so the bar is the same bar when the match resumes.
  return state.paused ? controls.map((control) => ({ ...control, disabled: true })) : controls
}

function roundControls(state: MatchState, dispatch: Dispatch): HostControl[] {
  switch (state.phase) {
    case 'intro':
      return introControls(state, dispatch)
    case 'connections':
    case 'sequences':
      return clueSetControls(state, dispatch)
    case 'wall':
      return wallControls(state, dispatch)
    case 'missingVowels':
      return vowelsControls(state, dispatch)
    case 'tiebreak':
      return tiebreakControls(state, dispatch)
    default:
      return []
  }
}

export { clueSetControls, introControls, tiebreakControls, vowelsControls, wallControls }
