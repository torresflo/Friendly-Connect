import { formatClock } from '@/engine/machine/match'
import { currentGroup } from '@/engine/machine/missingVowels'
import { MISSING_VOWELS_CLUE_WARN_SECONDS } from '@/engine/scoring'
import { missingVowelsDisplay } from '@/engine/vowels'
import { t } from '@/i18n'
import type { HostRoundProps } from './HostRoundProps'
import styles from './host.module.css'

/**
 * Round 4, as the host reads it: the whole category at once, each answer beside
 * the stripped board the room is looking at, with the live clue marked.
 *
 * The header carries the live clue's own count - how long it has been up
 * unanswered - set large, so the host can tell at a glance when one has
 * stalled and is worth skipping. It turns red once a clue has been up for
 * `MISSING_VOWELS_CLUE_WARN_SECONDS`.
 *
 * The buzzers stay on the host bar, where A and L have always been.
 */
export function HostVowels({ state }: HostRoundProps) {
  const vowels = state.vowels
  if (!vowels) return null
  const group = currentGroup(state.game, vowels)

  return (
    <div className={styles.panel}>
      <header className={styles.questionHead}>
        <div>
          <p className="eyebrow">
            {t('host.vowels.categoryOf', {
              n: vowels.groupIndex + 1,
              total: state.game.rounds.missingVowels.length,
            })}
          </p>
          <p className={styles.stageLine}>{group?.category ?? ''}</p>
        </div>
        {vowels.stage !== 'category' && (
          <div className={styles.clueTimer}>
            <p className="eyebrow">{t('host.vowels.clueTime')}</p>
            <span
              className={styles.clueTimerValue}
              aria-label={t('host.vowels.clueTime')}
              data-frozen={(vowels.stage !== 'playing' && vowels.stage !== 'buzzed') || undefined}
              data-stale={vowels.clueSeconds >= MISSING_VOWELS_CLUE_WARN_SECONDS || undefined}
            >
              {formatClock(vowels.clueSeconds)}
            </span>
          </div>
        )}
      </header>

      <ol className={styles.clueList}>
        {group?.items.map((item, index) => {
          const live = index === vowels.itemIndex && vowels.stage !== 'category'
          return (
            <li
              key={item.id}
              className={styles.vowelsRow}
              data-shown={live || undefined}
              data-newest={live || undefined}
              data-done={index < vowels.itemIndex || undefined}
            >
              <span className={styles.vowelsBoard}>{missingVowelsDisplay(item, state.game.language)}</span>
              <span className={styles.clueText}>{item.answer}</span>
            </li>
          )
        })}
      </ol>

      <p className={styles.stageLine}>{stageLine(state)}</p>
    </div>
  )
}

function stageLine(state: HostRoundProps['state']): string {
  const vowels = state.vowels
  if (!vowels) return ''
  const name = (team: 0 | 1) => state.teams[team].name

  if (vowels.stage === 'category') return t('host.vowels.category')
  if (vowels.stage === 'buzzed' && vowels.buzzed !== null) {
    // Nobody buzzes for a pass - the other team simply missed it.
    const passed = vowels.lockedOut.length > 0
    return passed
      ? t('host.vowels.overTo', { team: name(vowels.buzzed) })
      : t('host.vowels.buzzed', { team: name(vowels.buzzed) })
  }
  if (vowels.stage === 'playing') {
    const out = vowels.lockedOut.map((team) => name(team))
    return out.length > 0
      ? t('host.vowels.out', { teams: out.join(t('host.and')) })
      : t('host.vowels.open')
  }
  if (vowels.stage === 'revealed') return t('host.vowels.revealed')
  return vowels.timedOut ? t('host.vowels.timedOut') : t('host.vowels.allPlayed')
}
