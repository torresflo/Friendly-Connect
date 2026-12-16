import { formatClock } from '@/engine/machine/match'
import styles from './Clock.module.css'

/**
 * The host's clock, mirrored. The device never runs a timer of its own - the
 * engine owns the countdown, and a second opinion would only drift.
 */
export function Clock({
  secondsLeft,
  total,
  running,
  note,
}: {
  secondsLeft: number
  total: number
  running: boolean
  /** Why the clock is not moving, where nothing else on the screen says so. */
  note?: string | undefined
}) {
  // The share of the clock already spent, matching the host's points plate:
  // empty as the question opens, full as the clock reads zero.
  const spent = total > 0 ? total - secondsLeft : 0
  const fraction = total > 0 ? Math.max(0, Math.min(1, spent / total)) : 0

  return (
    <div className={styles.clock} data-running={running || undefined}>
      <div className={styles.fill} style={{ transform: `scaleX(${fraction})` }} />
      <span className={styles.value}>
        {formatClock(secondsLeft)}
        {note && ` · ${note}`}
      </span>
    </div>
  )
}
