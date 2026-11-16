import { formatClock } from '@/engine/machine/match'
import type { MatchAction, MatchState, TeamIndex } from '@/engine/machine/types'
import { t } from '@/i18n'
import styles from './Scoreboard.module.css'

/**
 * Scores, plus manual +/- for the moments a quiz night goes off-script.
 * Highlights whichever team is on the clock.
 *
 * Both screens show this one. `dispatch` is what tells them apart: with it the
 * +/- steppers are there, and without it - which is how the projected board
 * always gets it - this is a scoreline and nothing else.
 */
export function Scoreboard({
  state,
  dispatch,
}: {
  state: MatchState
  dispatch?: (action: MatchAction) => void
}) {
  const active = activeTeam(state)

  return (
    <div className={styles.board}>
      {state.teams.map((team, index) => (
        <div
          key={index}
          className={styles.team}
          data-side={index === 0 ? 'a' : 'b'}
          data-active={active === index || undefined}
        >
          {dispatch && (
            <div className={styles.adjust}>
              <button
                type="button"
                className={styles.step}
                onClick={() =>
                  dispatch({ type: 'ADJUST_SCORE', team: index as TeamIndex, delta: -1 })
                }
                aria-label={t('score.take', { team: team.name })}
              >
                −
              </button>
              <button
                type="button"
                className={styles.step}
                onClick={() =>
                  dispatch({ type: 'ADJUST_SCORE', team: index as TeamIndex, delta: 1 })
                }
                aria-label={t('score.give', { team: team.name })}
              >
                +
              </button>
            </div>
          )}
          <span className={styles.name}>{team.name}</span>
          <span className={styles.score} aria-label={t('score.of', { team: team.name })}>
            {team.score}
          </span>
        </div>
      ))}
    </div>
  )
}

/** Whose turn it is, or null in rounds without a turn. */
function activeTeam(state: MatchState): TeamIndex | null {
  if (state.clueSet) {
    if (state.clueSet.stage.kind === 'bonus') {
      return state.clueSet.activeTeam === 0 ? 1 : 0
    }
    return state.clueSet.activeTeam
  }
  if (state.wall) return state.wall.team
  if (state.vowels) return state.vowels.buzzed
  return null
}

/** The clock, shown above the board. */
export function Countdown({
  seconds,
  running,
  total,
}: {
  seconds: number
  running: boolean
  total: number
}) {
  const fraction = total > 0 ? Math.max(0, Math.min(1, seconds / total)) : 0
  const urgent = seconds <= 10 && seconds > 0

  return (
    <div className={styles.clock} data-urgent={urgent || undefined} data-paused={!running || undefined}>
      <svg viewBox="0 0 40 40" className={styles.dial} aria-hidden="true">
        <circle cx="20" cy="20" r="17" className={styles.dialTrack} />
        <circle
          cx="20"
          cy="20"
          r="17"
          className={styles.dialFill}
          pathLength={1}
          strokeDasharray={`${fraction} 1`}
        />
      </svg>
      <span className={styles.time}>{formatClock(seconds)}</span>
      {!running && seconds > 0 && <span className={styles.paused}>{t('score.paused')}</span>}
    </div>
  )
}
