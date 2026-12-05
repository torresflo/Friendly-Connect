import { missingVowelsDisplay } from '@/engine/vowels'
import { t } from '@/i18n'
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
          <p className="eyebrow">{t('round.tiebreak.title')}</p>
          <p className={styles.stageLine}>{clue.category}</p>
        </div>
      </header>

      <ol className={styles.clueList}>
        <li className={styles.vowelsRow} data-shown data-newest>
          <span className={styles.vowelsBoard}>{missingVowelsDisplay(clue.item, state.game.language)}</span>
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
    return t('host.tiebreak.category')
  }
  if (tiebreak.stage === 'buzzed' && tiebreak.buzzed !== null) {
    // There is no pass to warn about: whichever way this verdict goes, it is
    // the last one of the match.
    return t('host.tiebreak.buzzed', { team: name(tiebreak.buzzed) })
  }
  if (tiebreak.stage === 'playing') {
    return t('host.tiebreak.playing')
  }
  return t('host.tiebreak.done')
}
