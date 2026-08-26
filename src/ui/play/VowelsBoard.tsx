import { missingVowelsDisplay } from '@/engine/vowels'
import type { MissingVowelsItem } from '@/engine/schema'
import type { MatchState, TeamIndex } from '@/engine/machine/types'
import styles from './VowelsBoard.module.css'

/**
 * A stripped clue with its category and the two buzzer lamps: the board round 4
 * plays sixteen times and sudden death plays once.
 *
 * The two rounds keep their own state, their own sounds and their own way in
 * and out; this is only what the room looks at, so that a tiebreak clue is
 * unmistakably one more Missing Vowels question rather than a new screen with
 * new rules.
 *
 * Like every component in `ui/play/`, it takes no dispatch. The buzzers on it
 * are lamps - they are pressed on the host screen and on the teams' phones.
 */
export function VowelsBoard({
  state,
  category,
  item,
  revealed,
  buzzed,
  lockedOut,
  live,
}: {
  state: MatchState
  category: string
  item: MissingVowelsItem | undefined
  /** True once the answer is up. Never during sudden death, until it is won. */
  revealed: boolean
  buzzed: TeamIndex | null
  /** Teams that have already missed this clue. */
  lockedOut: TeamIndex[]
  /** Whether a buzz would be taken right now - both lamps dim when it would not. */
  live: boolean
}) {
  const display = item ? missingVowelsDisplay(item) : ''
  /*
   * The team on the hook got there by buzzing, unless the other team has
   * already missed - then the clue was passed to them and they answer with no
   * buzz of their own.
   */
  const passed = lockedOut.length > 0

  return (
    <div className={styles.round}>
      <div className={styles.stage}>
        {/* The category is this round's connection, so it wears the same plate
            a named connection wears in rounds 1 to 3 - and rides with the clue
            rather than hanging at the top of the screen, because the room has
            to read the pair together. */}
        <div className={`answer-plate ${styles.categoryPlate}`}>
          <p className="answer-plate__text">{category}</p>
        </div>

        <p className={styles.clue} data-revealed={revealed || undefined}>
          {revealed ? item?.answer : display}
        </p>

        {buzzed !== null && (
          <p className={styles.buzz} data-side={buzzed === 0 ? 'a' : 'b'}>
            {passed
              ? `Over to ${state.teams[buzzed].name}`
              : `${state.teams[buzzed].name} buzzed in`}
          </p>
        )}

        {revealed && <p className={styles.stripped}>{display}</p>}
      </div>

      <div className={styles.buzzers}>
        {([0, 1] as TeamIndex[]).map((team) => (
          <div
            key={team}
            className={styles.buzzer}
            data-side={team === 0 ? 'a' : 'b'}
            data-active={buzzed === team || undefined}
            data-dim={!live || lockedOut.includes(team) || undefined}
          >
            {state.teams[team].name}
            {lockedOut.includes(team) && <span className={styles.out}>out</span>}
          </div>
        ))}
      </div>
    </div>
  )
}
