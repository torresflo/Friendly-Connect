import { useEffect, useRef, useState } from 'react'
import type { DeviceBuzzerView, DeviceView } from '../view'
import type { Rejection } from './DeviceApp'
import { Clock } from './Clock'
import { ScoreLine } from './ScoreLine'
import styles from './Buzzer.module.css'

const REJECTION_TEXT: Record<Rejection['reason'], string> = {
  'not-your-turn': 'Not your question',
  'too-early': 'Wait for the first clue',
  'out-of-time': "Time's up",
  'locked-out': "You're out on this one",
  'someone-buzzed': 'Too late',
  'not-now': 'Not right now',
}

/**
 * One big button.
 *
 * A disarmed button is still pressable on purpose. Prevention handles the
 * common case - a dead-looking button with the reason on its face - but a
 * player who taps anyway deserves an answer, and in round 4 the honest answer
 * is sometimes "the other team got there by 30 milliseconds", which no amount
 * of greying out could have prevented.
 */
export function Buzzer({
  view,
  buzzer,
  rejection,
  onBuzz,
}: {
  view: DeviceView
  buzzer: DeviceBuzzerView
  rejection: Rejection | null
  onBuzz: () => number
}) {
  const [flash, setFlash] = useState<Rejection['reason'] | null>(null)
  const mine = useRef<number | null>(null)

  useEffect(() => {
    if (!rejection) {
      setFlash(null)
      return
    }
    // Only react to a rejection of *this* device's own tap.
    if (rejection.nonce !== mine.current) return
    setFlash(rejection.reason)
    navigator.vibrate?.(200)
  }, [rejection])

  const held = buzzer.buzzedBy !== null
  const mineHeld = buzzer.buzzedBy === view.slot

  const state = flash
    ? 'rejected'
    : mineHeld
      ? 'held'
      : held
        ? 'theirs'
        : buzzer.armed
          ? 'armed'
          : 'dead'

  const label = flash
    ? REJECTION_TEXT[flash]
    : mineHeld
      ? 'You buzzed in'
      : held
        ? `${view.otherTeamName} buzzed in`
        : buzzer.armed
          ? 'BUZZ'
          : (buzzer.reason ?? 'Waiting')

  return (
    <div className={styles.screen}>
      <ScoreLine view={view} />
      {/* Sudden death runs against no clock, and a frozen 0:00 would read as
          one that had run out. It sends no total, and the phone draws none. */}
      {buzzer.totalSeconds > 0 && (
        <Clock
          secondsLeft={buzzer.secondsLeft}
          total={buzzer.totalSeconds}
          running={buzzer.running}
        />
      )}
      <button
        type="button"
        className={styles.buzzer}
        data-state={state}
        aria-label="Buzz"
        onPointerDown={() => {
          if (held) return
          mine.current = onBuzz()
          if (buzzer.armed) navigator.vibrate?.(40)
        }}
      >
        {label}
      </button>
    </div>
  )
}
