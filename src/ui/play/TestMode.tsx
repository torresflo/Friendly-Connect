import { ROUND_ORDER, ROUND_TITLES } from '@/engine/machine/match'
import type { MatchAction, MatchState, RoundId, TeamIndex } from '@/engine/machine/types'
import styles from './TestMode.module.css'

/**
 * Test mode: the rehearsal switch. It exists so a host can check a game they
 * have just written without playing three rounds to reach the fourth, and so
 * the wall can be tried out with its answers visible.
 *
 * Everything test mode offers is here - the switch on the setup screen and the
 * round jumper that rides above the host bar during play - so it is one file
 * to read and one file to delete if the idea ever stops earning its keep.
 * The engine enforces it: `GO_TO_ROUND` does nothing while the flag is off.
 */

type Props = {
  state: MatchState
  dispatch: (action: MatchAction) => void
}

/** Which wall a round button opens, and which team picks first. */
function firstTeamFor(round: RoundId, setupPick: TeamIndex): TeamIndex {
  if (round === 'connections') return setupPick
  // Sequences normally goes to whoever did not pick first in Connections.
  if (round === 'sequences') return (setupPick === 0 ? 1 : 0) as TeamIndex
  return 0
}

/** The switch, and a way straight into any round. Setup screen. */
export function TestModePanel({ state, dispatch, firstPick }: Props & { firstPick: TeamIndex }) {
  return (
    <div className={`panel ${styles.panel}`}>
      <label className={styles.toggle}>
        <input
          type="checkbox"
          checked={state.testMode}
          onChange={(event) =>
            dispatch({ type: 'SET_TEST_MODE', enabled: event.target.checked })
          }
        />
        Test mode
      </label>

      <p className={`faint ${styles.blurb}`}>
        Open any round without playing the ones before it, and show the wall's
        connections while it is still being solved. Scoring is untouched.
      </p>

      {state.testMode && (
        <div className={styles.rounds}>
          {ROUND_ORDER.map((round) => (
            <button
              key={round}
              type="button"
              className="btn"
              onClick={() =>
                dispatch({
                  type: 'GO_TO_ROUND',
                  round,
                  firstTeam: firstTeamFor(round, firstPick),
                })
              }
            >
              {ROUND_TITLES[round]}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** The jumper that sits above the host bar for the rest of the match. */
export function TestModeBar({ state, dispatch }: Props) {
  return (
    <div className={styles.bar}>
      <span className={styles.flag}>Test mode</span>

      {ROUND_ORDER.map((round) => (
        <button
          key={round}
          type="button"
          className={`btn btn--ghost ${styles.jump}`}
          data-current={state.phase === round || undefined}
          onClick={() =>
            dispatch({ type: 'GO_TO_ROUND', round, firstTeam: round === 'sequences' ? 1 : 0 })
          }
        >
          {ROUND_TITLES[round]}
        </button>
      ))}

      {/* Round 3 is played twice, and the second turn is worth reaching
          directly - each team picks its own wall once it gets there. */}
      {state.phase === 'wall' && (
        <button
          type="button"
          className={`btn btn--ghost ${styles.jump}`}
          onClick={() =>
            dispatch({
              type: 'GO_TO_ROUND',
              round: 'wall',
              firstTeam: state.wall?.team === 0 ? 1 : 0,
            })
          }
        >
          {state.wall?.team === 0 ? `${state.teams[1].name}'s wall` : `${state.teams[0].name}'s wall`}
        </button>
      )}

      <div className="spacer" />

      <button
        type="button"
        className={`btn btn--ghost ${styles.jump}`}
        onClick={() => dispatch({ type: 'SET_TEST_MODE', enabled: false })}
      >
        <span className="key">D</span>
        Leave test mode
      </button>
    </div>
  )
}
