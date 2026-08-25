import { BONUS_POINTS, cluePoints, maxClues } from '@/engine/scoring'
import type { MatchState } from '@/engine/machine/types'
import type { HostControl } from '../HostBar'
import { signed, type Dispatch } from './controls'

/** Rounds 1 and 2, one table per stage of the question. */
export function clueSetControls(state: MatchState, dispatch: Dispatch): HostControl[] {
  const clueSet = state.clueSet
  const stage = clueSet?.stage
  if (!clueSet || !stage) return []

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

    case 'bonus':
      return [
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
