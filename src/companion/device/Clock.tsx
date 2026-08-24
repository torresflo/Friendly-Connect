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
}: {
  secondsLeft: number
  total: number
  running: boolean
}) {
  const fraction = total > 0 ? Math.max(0, Math.min(1, secondsLeft / total)) : 0

  return (
    <div className={styles.clock} data-running={running || undefined}>
      <div className={styles.fill} style={{ transform: `scaleX(${fraction})` }} />
      <span className={styles.value}>{formatClock(secondsLeft)}</span>
    </div>
  )
}
