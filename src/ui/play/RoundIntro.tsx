import { ROUND_INTROS, ROUND_ORDER, ROUND_TITLES } from '@/engine/machine/match'
import type { RoundProps } from './RoundProps'
import styles from './RoundIntro.module.css'

/**
 * The card that goes up in front of a round: its number, its name, and what it
 * is in two sentences, while the host explains the rules to the room.
 *
 * It is the one board with nothing of the game file on it. The words are the
 * rules of Friendly Connect rather than anything anybody wrote in the editor,
 * so they come from `ROUND_INTROS` and are the same on every screen this app
 * has ever put up - which is also why there is nothing here to keep back from
 * the audience.
 *
 * Silent, like the setup screen and the final scores: a round's music belongs
 * to its clock, and this card has none.
 */
export function RoundIntro({ state }: RoundProps) {
  const intro = state.intro
  if (!intro) return null

  return (
    <div className={styles.card}>
      <p className={styles.number}>
        Round {ROUND_ORDER.indexOf(intro.round) + 1} of {ROUND_ORDER.length}
      </p>
      <h1 className={styles.title}>{ROUND_TITLES[intro.round]}</h1>
      <p className={styles.blurb}>{ROUND_INTROS[intro.round]}</p>
    </div>
  )
}
