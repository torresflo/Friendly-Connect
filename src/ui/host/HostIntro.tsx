import { ROUND_INTROS, ROUND_ORDER, ROUND_TITLES } from '@/engine/machine/match'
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
            Round {ROUND_ORDER.indexOf(intro.round) + 1} of {ROUND_ORDER.length}
          </p>
          <p className={styles.answerText}>{ROUND_TITLES[intro.round]}</p>
        </div>
      </header>

      <div className={styles.answerBlock}>
        <p className="eyebrow">On the room's screen</p>
        <p className={styles.answerText}>{ROUND_INTROS[intro.round]}</p>
      </div>

      <p className={styles.stageLine}>
        {opensOn(intro.round, state.teams[intro.firstTeam].name)}
      </p>
    </div>
  )
}

/** Who the round starts with, in the words that round would use. */
function opensOn(round: RoundId, first: string): string {
  if (round === 'connections' || round === 'sequences') return `${first} pick first.`
  // Both teams play a wall, and either could go first; round 4 has no turns at
  // all, so naming a team there would only be misleading.
  if (round === 'wall') return `${first} take the first wall.`
  return 'Open to both teams from the first clue.'
}
