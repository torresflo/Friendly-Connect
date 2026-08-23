import { useEffect, useMemo } from 'react'
import {
  clueNumber,
  currentGroup,
  currentItem,
  totalClues,
} from '@/engine/machine/missingVowels'
import { missingVowelsDisplay } from '@/engine/vowels'
import type { TeamIndex } from '@/engine/machine/types'
import { useHostControls, type HostControl } from './HostBar'
import { Countdown } from './Scoreboard'
import type { RoundProps } from '../routes/Play'
import styles from './MissingVowelsRound.module.css'

/**
 * Round 4. A buzzer round: A buzzes for team A, L for team B. The clock stops
 * the moment someone buzzes so the host can adjudicate without losing time.
 */
export function MissingVowelsRound({ state, dispatch, sound, setControls }: RoundProps) {
  const vowels = state.vowels
  const group = vowels ? currentGroup(state.game, vowels) : undefined
  const item = vowels ? currentItem(state.game, vowels) : undefined

  /* The buzzer is the one sound the round really needs. */
  const buzzed = vowels?.buzzed ?? null
  useEffect(() => {
    if (buzzed !== null) sound.play('buzzer')
  }, [buzzed, sound])

  const controls = useMemo<HostControl[]>(() => {
    if (!vowels) return []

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
            label: 'Nobody has it',
            hotkey: ' ',
            onPress: () => dispatch({ type: 'NEXT_CLUE' }),
          },
          {
            id: 'timer',
            label: vowels.running ? 'Pause clock' : 'Resume clock',
            hotkey: 't',
            onPress: () => dispatch({ type: 'TOGGLE_TIMER' }),
          },
        ]

      case 'buzzed':
        return [
          {
            id: 'right',
            label: 'Correct (+1)',
            hotkey: 'c',
            tone: 'good',
            onPress: () => dispatch({ type: 'VOWELS_VERDICT', correct: true }),
          },
          {
            id: 'wrong',
            label: 'Wrong (−1)',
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
  }, [vowels, group, state.teams, dispatch])

  useHostControls(setControls, controls)

  if (!vowels) return null

  if (vowels.stage === 'done') {
    return (
      <div className={styles.centered}>
        <p className="eyebrow">Missing Vowels</p>
        <p className={styles.doneText}>
          {vowels.timedOut ? "Time's up" : 'All clues played'}
        </p>
      </div>
    )
  }

  if (vowels.stage === 'category') {
    return (
      <div className={styles.centered}>
        <p className="eyebrow">Category {vowels.groupIndex + 1} of 4</p>
        <h2 className={styles.category}>{group?.category}</h2>
      </div>
    )
  }

  const display = item ? missingVowelsDisplay(item) : ''
  const revealed = vowels.stage === 'revealed'

  return (
    <div className={styles.round}>
      <div className={styles.top}>
        <p className={styles.category2}>{group?.category}</p>
        <p className="faint">
          {clueNumber(state.game, vowels)} of {totalClues(state.game)}
        </p>
        <div className="spacer" />
        <Countdown
          seconds={vowels.secondsLeft}
          running={vowels.running}
          total={state.settings.missingVowelsSeconds}
        />
      </div>

      <div className={styles.stage}>
        <p className={styles.clue} data-revealed={revealed || undefined}>
          {revealed ? item?.answer : display}
        </p>

        {vowels.stage === 'buzzed' && vowels.buzzed !== null && (
          <p className={styles.buzz} data-side={vowels.buzzed === 0 ? 'a' : 'b'}>
            {state.teams[vowels.buzzed].name} buzzed in
          </p>
        )}

        {revealed && <p className={styles.stripped}>{display}</p>}
      </div>

      <div className={styles.buzzers}>
        {([0, 1] as TeamIndex[]).map((team) => (
          <button
            key={team}
            type="button"
            className={styles.buzzer}
            data-side={team === 0 ? 'a' : 'b'}
            data-active={vowels.buzzed === team || undefined}
            disabled={vowels.stage !== 'playing' || vowels.lockedOut.includes(team)}
            onClick={() => dispatch({ type: 'BUZZ', team })}
          >
            <span className="key">{team === 0 ? 'A' : 'L'}</span>
            {state.teams[team].name}
            {vowels.lockedOut.includes(team) && <span className={styles.out}>out</span>}
          </button>
        ))}
      </div>
    </div>
  )
}
