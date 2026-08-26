import { missingVowelsDisplay } from '@/engine/vowels'
import type { HostRoundProps } from './HostRoundProps'
import styles from './host.module.css'

/**
 * Sudden death, as the host reads it: the one clue, its category, and the
 * answer - which the room does not have and must not get until it is won.
 *
 * The buzzers stay on the host bar, where A and L have always been.
 */
export function HostTiebreak({ state }: HostRoundProps) {
  const tiebreak = state.tiebreak
  const clue = state.game.rounds.tiebreak
  if (!tiebreak || !clue) return null

  return (
    <div className={styles.panel}>
      <header className={styles.questionHead}>
        <div>
          <p className="eyebrow">Sudden death</p>
          <p className={styles.stageLine}>{clue.category}</p>
        </div>
      </header>

      <ol className={styles.clueList}>
        <li className={styles.vowelsRow} data-shown data-newest>
          <span className={styles.vowelsBoard}>{missingVowelsDisplay(clue.item)}</span>
          <span className={styles.clueText}>{clue.item.answer}</span>
        </li>
      </ol>

      <p className={styles.stageLine}>{stageLine(state)}</p>
    </div>
  )
}

function stageLine(state: HostRoundProps['state']): string {
  const tiebreak = state.tiebreak
  if (!tiebreak) return ''
  const name = (team: 0 | 1) => state.teams[team].name

  if (tiebreak.stage === 'category') {
    return 'The scores are level. Read the category, then put the clue up'
  }
  if (tiebreak.stage === 'buzzed' && tiebreak.buzzed !== null) {
    // There is no pass to warn about: whichever way this verdict goes, it is
    // the last one of the match.
    return `${name(tiebreak.buzzed)} buzzed in - this answer decides it`
  }
  if (tiebreak.stage === 'playing') {
    return 'Open to both teams - the first buzz wins or loses the match'
  }
  return 'The match has a winner'
}
