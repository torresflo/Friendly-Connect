import { CompanionPanel } from '@/companion/CompanionPanel'
import type { Companions } from '@/companion/useCompanions'
import type { Projector } from '@/player/useProjector'
import type { TeamIndex } from '@/engine/machine/types'
import type { HostRoundProps } from './HostRoundProps'
import { TestModePanel } from './TestMode'
import styles from './Setup.module.css'

/** Team names, clock lengths and who picks first. */
export function Setup({
  state,
  dispatch,
  companions,
  projector,
}: HostRoundProps & { companions?: Companions; projector?: Projector }) {
  const first = state.setupFirst
  const setFirst = (team: TeamIndex) => dispatch({ type: 'SET_FIRST_TEAM', team })

  return (
    <div className={styles.setup}>
      <h1 className={styles.title}>{state.game.title}</h1>

      <div className={styles.teams}>
        {state.teams.map((team, index) => (
          <div key={index} className={`panel ${styles.team}`} data-side={index === 0 ? 'a' : 'b'}>
            <div className="field">
              <label htmlFor={`team-${index}`}>Team {index === 0 ? 'A' : 'B'}</label>
              <input
                id={`team-${index}`}
                className="input"
                value={team.name}
                onChange={(event) =>
                  dispatch({
                    type: 'SET_TEAM_NAME',
                    team: index as TeamIndex,
                    name: event.target.value,
                  })
                }
              />
            </div>
            <label className={styles.firstPick}>
              <input
                type="radio"
                name="first"
                checked={first === index}
                onChange={() => setFirst(index as TeamIndex)}
              />
              Picks first
            </label>
          </div>
        ))}
      </div>

      <button
        type="button"
        className="btn btn--ghost"
        onClick={() => setFirst(Math.random() < 0.5 ? 0 : 1)}
      >
        Pick who plays first at random
      </button>

      <details className={`panel ${styles.settings}`}>
        <summary>Clocks and house rules</summary>
        <div className={styles.settingsGrid}>
          <NumberField
            label="Connections & Sequences"
            suffix="seconds per question"
            value={state.settings.clueSetSeconds}
            onChange={(clueSetSeconds) => dispatch({ type: 'SET_SETTINGS', settings: { clueSetSeconds } })}
          />
          <NumberField
            label="Connecting Wall"
            suffix="seconds per wall"
            value={state.settings.wallSeconds}
            onChange={(wallSeconds) => dispatch({ type: 'SET_SETTINGS', settings: { wallSeconds } })}
          />
          <NumberField
            label="Missing Vowels"
            suffix="seconds for the round"
            value={state.settings.missingVowelsSeconds}
            onChange={(missingVowelsSeconds) =>
              dispatch({ type: 'SET_SETTINGS', settings: { missingVowelsSeconds } })
            }
          />
        </div>
      </details>

      {/* The match is played on two screens, so this is the first thing to do
          - before the team names, really. It is a button rather than something
          automatic because opening a window needs a real click behind it. */}
      {projector && (
        <div
          className={`panel ${styles.projector}`}
          data-live={projector.status === 'live' || undefined}
        >
          <div className={styles.projectorHead}>
            <div>
              <h2 className={styles.panelTitle}>Player screen</h2>
              <p className="faint">
                {projector.status === 'live'
                  ? 'On. Drag it onto the screen the room can see.'
                  : 'Opens in a second window. It shows the board and plays the sound.'}
              </p>
            </div>
            <button
              type="button"
              className={`btn ${projector.status === 'live' ? 'btn--ghost' : 'btn--primary'}`}
              onClick={projector.open}
            >
              <span className="key">P</span>
              {projector.status === 'live' ? 'Bring it to the front' : 'Open the player screen'}
            </button>
          </div>
        </div>
      )}

      {companions && (
        <CompanionPanel
          companions={companions}
          teamNames={[state.teams[0].name, state.teams[1].name]}
        />
      )}

      <TestModePanel state={state} dispatch={dispatch} firstPick={first} />

      <button
        type="button"
        className="btn btn--primary btn--lg"
        onClick={() => dispatch({ type: 'START_MATCH', firstTeam: first })}
      >
        Start the match
      </button>

      {/* Shortcuts live on this screen only - there is nothing to press on the
          other one. */}
      <p className={`faint ${styles.hint}`}>
        During play: <span className="key">Space</span> reveal ·{' '}
        <span className="key">C</span> correct · <span className="key">X</span> wrong ·{' '}
        <span className="key">A</span>/<span className="key">L</span> buzzers ·{' '}
        <span className="key">P</span> player screen · <span className="key">M</span> mute the room ·{' '}
        <span className="key">H</span> hide this bar · <span className="key">D</span> test mode
      </p>
    </div>
  )
}

function NumberField({
  label,
  suffix,
  value,
  onChange,
}: {
  label: string
  suffix: string
  value: number
  onChange: (value: number) => void
}) {
  return (
    <div className="field">
      <label>{label}</label>
      <div className="row">
        <input
          className="input"
          type="number"
          min={5}
          max={600}
          value={value}
          onChange={(event) => {
            const next = Number(event.target.value)
            if (Number.isFinite(next) && next > 0) onChange(Math.round(next))
          }}
        />
        <span className="faint">{suffix}</span>
      </div>
    </div>
  )
}
