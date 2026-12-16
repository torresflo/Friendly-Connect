import { CompanionPanel } from '@/companion/CompanionPanel'
import type { Companions } from '@/companion/useCompanions'
import type { Projector } from '@/player/useProjector'
import { t } from '@/i18n'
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
  soundTest,
}: HostRoundProps & {
  companions?: Companions
  projector?: Projector
  /** The speaker check. Offered only while a player window is up to play it. */
  soundTest?: { playing: boolean; toggle: () => void }
}) {
  const first = state.setupFirst
  const setFirst = (team: TeamIndex) => dispatch({ type: 'SET_FIRST_TEAM', team })

  return (
    <div className={styles.setup}>
      <h1 className={styles.title}>{state.game.title}</h1>

      <div className={styles.teams}>
        {state.teams.map((team, index) => (
          <div key={index} className={`panel ${styles.team}`} data-side={index === 0 ? 'a' : 'b'}>
            <div className="field">
              <label htmlFor={`team-${index}`}>{index === 0 ? t('setup.teamA') : t('setup.teamB')}</label>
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
              {t('setup.picksFirst')}
            </label>
          </div>
        ))}
      </div>

      <button
        type="button"
        className="btn btn--ghost"
        onClick={() => setFirst(Math.random() < 0.5 ? 0 : 1)}
      >
        {t('setup.random')}
      </button>

      <details className={`panel ${styles.settings}`}>
        <summary>{t('setup.clocks')}</summary>
        <div className={styles.settingsGrid}>
          <NumberField
            label={t('setup.clocks.clueSet')}
            suffix={t('setup.clocks.perQuestion')}
            value={state.settings.clueSetSeconds}
            onChange={(clueSetSeconds) => dispatch({ type: 'SET_SETTINGS', settings: { clueSetSeconds } })}
          />
          <NumberField
            label={t('round.wall.title')}
            suffix={t('setup.clocks.perWall')}
            value={state.settings.wallSeconds}
            onChange={(wallSeconds) => dispatch({ type: 'SET_SETTINGS', settings: { wallSeconds } })}
          />
          <NumberField
            label={t('round.missingVowels.title')}
            suffix={t('setup.clocks.perRound')}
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
              <h2 className={styles.panelTitle}>{t('setup.player.title')}</h2>
              <p className="faint">
                {projector.status === 'live'
                  ? t('setup.player.on')
                  : t('setup.player.off')}
              </p>
            </div>
            <button
              type="button"
              className={`btn ${projector.status === 'live' ? 'btn--ghost' : 'btn--primary'}`}
              onClick={projector.open}
            >
              <span className="key">P</span>
              {projector.status === 'live' ? t('setup.player.front') : t('setup.player.open')}
            </button>
          </div>
          {soundTest && projector.status === 'live' && (
            <div className={styles.soundTest}>
              <button type="button" className="btn btn--ghost" onClick={soundTest.toggle}>
                {soundTest.playing ? t('setup.sound.stop') : t('setup.sound.play')}
              </button>
              <p className="faint">{t('setup.sound.hint')}</p>
            </div>
          )}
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
        {t('setup.start')}
      </button>

      {/* Shortcuts live on this screen only - there is nothing to press on the
          other one. */}
      <p className={`faint ${styles.hint}`}>
        {t('setup.keys.during')} <span className="key">{t('key.space')}</span>{' '}
        {t('setup.keys.reveal')} · <span className="key">C</span> {t('setup.keys.correct')} ·{' '}
        <span className="key">X</span> {t('setup.keys.wrong')} ·{' '}
        <span className="key">A</span>/<span className="key">L</span> {t('setup.keys.buzzers')} ·{' '}
        <span className="key">P</span> {t('setup.keys.player')} · <span className="key">T</span>{' '}
        {t('setup.keys.pause')} · <span className="key">M</span> {t('setup.keys.mute')} · <span className="key">H</span> {t('setup.keys.hide')} ·{' '}
        <span className="key">D</span> {t('setup.keys.test')}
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
