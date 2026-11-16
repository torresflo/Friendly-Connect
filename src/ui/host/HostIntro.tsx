import { ROUND_ORDER } from '@/engine/machine/match'
import { t } from '@/i18n'
import { roundIntro, roundTitle } from '@/i18n/names'
import type { RoundId } from '@/engine/machine/types'
import type { HostRoundProps } from './HostRoundProps'
import styles from './host.module.css'

/**
 * The title card, as the host reads it.
 *
 * The one panel that shows exactly what the room is being shown: the words are
 * the rules, and the host is saying them out loud while the same paragraph is
 * up on the projector. What is here and not there is what happens next - whose
 * turn the round opens on, so the host knows who to look at when they start it.
 */
export function HostIntro({ state }: HostRoundProps) {
  const intro = state.intro
  if (!intro) return null

  return (
    <div className={styles.panel}>
      <header className={styles.questionHead}>
        <div>
          <p className="eyebrow">
            {t('host.roundOf', { n: ROUND_ORDER.indexOf(intro.round) + 1, total: ROUND_ORDER.length })}
          </p>
          <p className={styles.answerText}>{roundTitle(intro.round)}</p>
        </div>
      </header>

      <div className={styles.answerBlock}>
        <p className="eyebrow">{t('host.intro.onScreen')}</p>
        <p className={styles.answerText}>{roundIntro(intro.round)}</p>
      </div>

      <p className={styles.stageLine}>
        {opensOn(intro.round, state.teams[intro.firstTeam].name)}
      </p>
    </div>
  )
}

/** Who the round starts with, in the words that round would use. */
function opensOn(round: RoundId, first: string): string {
  if (round === 'connections' || round === 'sequences') return t('host.intro.pickFirst', { team: first })
  // Both teams play a wall, and either could go first; round 4 has no turns at
  // all, so naming a team there would only be misleading.
  if (round === 'wall') return t('host.intro.firstWall', { team: first })
  return t('host.intro.openToBoth')
}
