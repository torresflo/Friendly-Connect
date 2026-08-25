import { matchResult } from '@/engine/machine/match'
import type { MatchState } from '@/engine/machine/types'
import styles from './FinalScores.module.css'

/**
 * The end screen, on both screens. `onExit` is the host's way back to the
 * library; the projected board is handed none and so ends on the verdict.
 */
export function FinalScores({ state, onExit }: { state: MatchState; onExit?: () => void }) {
  const { winner, tie } = matchResult(state)

  return (
    <div className={styles.final}>
      <p className="eyebrow">{state.game.title}</p>

      <div className={styles.scores}>
        {state.teams.map((team, index) => (
          <div
            key={index}
            className={styles.team}
            data-side={index === 0 ? 'a' : 'b'}
            data-winner={winner === index || undefined}
          >
            <span className={styles.name}>{team.name}</span>
            <span className={styles.score}>{team.score}</span>
          </div>
        ))}
      </div>

      <h1 className={styles.verdict}>
        {tie
          ? 'A tie — sudden death on a spare question'
          : `${state.teams[winner ?? 0].name} win`}
      </h1>

      {onExit && (
        <button type="button" className="btn btn--lg" onClick={onExit}>
          Back to the library
        </button>
      )}
    </div>
  )
}
