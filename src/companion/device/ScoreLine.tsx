import type { DeviceView } from '../view'
import styles from './ScoreLine.module.css'

/** The strip along the top of every device screen: who is who, and the score. */
export function ScoreLine({ view }: { view: DeviceView }) {
  const mine = view.scores[view.slot]
  const theirs = view.scores[view.slot === 0 ? 1 : 0]

  return (
    <header className={styles.line}>
      <span className={styles.round}>{view.roundTitle}</span>
      <span className={styles.spacer} />
      <span className={styles.score} data-mine="true">
        <span className={styles.name}>{view.teamName}</span>
        <span className={styles.value} aria-label={`${view.teamName} score`}>
          {mine}
        </span>
      </span>
      <span className={styles.score}>
        <span className={styles.name}>{view.otherTeamName}</span>
        <span className={styles.value} aria-label={`${view.otherTeamName} score`}>
          {theirs}
        </span>
      </span>
    </header>
  )
}
