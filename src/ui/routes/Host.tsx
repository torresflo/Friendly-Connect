import { useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { useCompanions } from '@/companion/useCompanions'
import { GLYPH_IDS, WALL_GLYPHS } from '@/engine/glyphs'
import { clockOn, initMatch, matchReducer } from '@/engine/machine/match'
import { t } from '@/i18n'
import { roundTitle } from '@/i18n/names'
import type { ScreenChannel } from '@/player/channel'
import { useProjector } from '@/player/useProjector'
import type { GameFile } from '@/engine/schema'
import { useCountdown } from '../hooks/useCountdown'
import { useFullscreen } from '../hooks/useFullscreen'
import { useHotkeys, type HotkeyMap } from '../hooks/useHotkeys'
import { controlsFor } from '../host/controls/controls'
import { HostBar } from '../host/HostBar'
import { HostClueSet } from '../host/HostClueSet'
import { HostIntro } from '../host/HostIntro'
import { HostTiebreak } from '../host/HostTiebreak'
import { HostVowels } from '../host/HostVowels'
import { HostWall } from '../host/HostWall'
import { Setup } from '../host/Setup'
import { TestModeBar } from '../host/TestMode'
import { FinalScores } from '../play/FinalScores'
import { Countdown, Scoreboard } from '../play/Scoreboard'
import styles from './Host.module.css'

/**
 * The host's screen. It owns the match state and the wiring the engine
 * deliberately does not: the clock's heartbeat, keyboard shortcuts, the team
 * devices, and the link to the player window.
 *
 * There are two screens now, and this is the one with the buttons. The board
 * the room watches is `src/player`, a second window this one opens and feeds -
 * it holds no reducer and no clock of its own, so everything that happens in
 * the match happens here or on a team's phone.
 *
 * What that buys the host: no more reading an answer off the screen the
 * audience is looking at. Every clue, every answer and every host note is on
 * this page from the moment the question opens.
 */
export function Host({
  game,
  onExit,
  makeTransport,
  makeChannel,
}: {
  game: GameFile
  onExit: () => void
  /**
   * How to reach the companion relay. Left out in the app, which means a real
   * WebSocket; supplied by tests so the host and a device can be wired
   * together without a socket. The same seam `DeviceApp` takes.
   */
  makeTransport?: Parameters<typeof useCompanions>[2]
  /**
   * How to reach the player window. Left out in the app, which means a real
   * `BroadcastChannel`; supplied by tests so both screens can be rendered into
   * one jsdom. The same seam `PlayerScreen` takes.
   */
  makeChannel?: () => ScreenChannel
}) {
  const [state, dispatch] = useReducer(matchReducer, game, (g) =>
    initMatch(g, {}, [t('setup.teamA'), t('setup.teamB')]),
  )
  const [hostBarHidden, setHostBarHidden] = useState(false)
  /* The room's sound is in the other window, so this is what to mute. It rides
     the channel envelope rather than `MatchState`: like device presence, it is
     not a rule of the game. */
  const [muted, setMuted] = useState(false)
  /* Which hieroglyph the host's pointer is over on a picker. Envelope state like
     `muted`: the room mirrors it, the rulebook never reads it. */
  const [hover, setHover] = useState<string | null>(null)
  const picking = state.clueSet?.stage.kind === 'picking' || state.wall?.stage === 'picking'
  useEffect(() => {
    // A picked button unmounts without a mouseleave, so clear it by hand.
    if (!picking) setHover(null)
  }, [picking])
  /* The speaker check on the setup screen. Envelope state too: the sound plays
     in the other window, and the match never knows about it. */
  const [soundTest, setSoundTest] = useState(false)
  const { isFullscreen, toggle: toggleFullscreen } = useFullscreen()
  /* Opens no socket until the host asks for phones, so a match without them
     touches the network exactly as much as it did before: not at all. */
  const companions = useCompanions(state, dispatch, makeTransport)
  /*
   * What the room is told besides the match. The join codes go with it so the
   * player screen can put them up on the projector - a team scanning from its
   * own table beats four people leaning over the host's laptop.
   */
  const projector = useProjector(
    state,
    {
      muted,
      hover: picking ? hover : null,
      soundTest,
      join:
        companions.status === 'ready' && companions.room && companions.origin
          ? { room: companions.room, origin: companions.origin }
          : null,
    },
    makeChannel,
  )

  /* A test ends with the setup screen or the player window, so neither a match
     nor a reopened window ever starts with it already playing. */
  const canTestSound = state.phase === 'setup' && projector.status === 'live'
  useEffect(() => {
    if (!canTestSound) setSoundTest(false)
  }, [canTestSound])

  const testMode = state.testMode

  /* The engine owns the countdown; this only decides when a second passes. It
     is this window's job alone - the player window renders the clock it is
     handed and never advances one. */
  const { paused } = state
  const canPause = clockOn(state)
  const tick = useCallback(() => dispatch({ type: 'TICK' }), [])
  useCountdown(canPause && !paused, tick)
  const togglePause = useCallback(
    () => dispatch({ type: 'SET_PAUSED', paused: !paused }),
    [paused],
  )

  const controls = useMemo(() => controlsFor(state, dispatch), [state])

  /* Hotkeys the round declares, plus the global ones. */
  const hotkeys = useMemo<HotkeyMap>(() => {
    const map: HotkeyMap = {
      f: toggleFullscreen,
      h: () => setHostBarHidden((hidden) => !hidden),
      m: () => setMuted((value) => !value),
      p: projector.open,
      t: canPause ? togglePause : undefined,
      d: () => dispatch({ type: 'SET_TEST_MODE', enabled: !testMode }),
      escape: onExit,
    }
    for (const control of controls) {
      if (control.hotkey && !control.disabled) map[control.hotkey] = control.onPress
    }
    // Glyph picking is positional, so bind it here rather than making the
    // round declare six near-identical controls. The wall picks the same way,
    // from its own two.
    if (state.clueSet?.stage.kind === 'picking') {
      GLYPH_IDS.forEach((glyph, index) => {
        map[String(index + 1)] = () => dispatch({ type: 'PICK_GLYPH', glyph })
      })
    }
    if (state.wall?.stage === 'picking') {
      WALL_GLYPHS.forEach((glyph, index) => {
        map[String(index + 1)] = () => dispatch({ type: 'PICK_WALL', glyph })
      })
    }
    return map
  }, [
    canPause,
    controls,
    onExit,
    projector.open,
    state.clueSet?.stage.kind,
    state.wall?.stage,
    testMode,
    toggleFullscreen,
    togglePause,
  ])

  useHotkeys(hotkeys)

  const title =
    state.phase === 'setup'
      ? t('title.setup')
      : state.phase === 'final'
        ? t('title.final')
        : // The card in front of a round says the round's name in letters a
          // foot high; the header would only be saying it a second time.
          state.phase === 'intro'
          ? t('title.comingUp')
          : roundTitle(state.phase)

  const rounds = { state, dispatch, onHover: setHover }

  return (
    <div className={styles.board} data-hidden-bar={hostBarHidden || undefined}>
      <header className={styles.top}>
        <p className="eyebrow">{title}</p>
        <div className="spacer" />
        {muted && <span className={styles.flag}>{t('host.muted')}</span>}
        <ProjectorChip projector={projector} />
        {/* The clocks the host is reading. The same three renders hang on the
            player screen; both are driven by the one state. */}
        {state.clueSet && state.clueSet.stage.kind !== 'picking' && (
          <Countdown
            seconds={state.clueSet.secondsLeft}
            running={state.clueSet.running && !paused}
            total={state.settings.clueSetSeconds}
          />
        )}
        {state.wall && state.wall.stage !== 'picking' && (
          <Countdown
            seconds={state.wall.secondsLeft}
            running={state.wall.running && !paused}
            total={state.settings.wallSeconds}
          />
        )}
        {state.vowels && (
          <Countdown
            seconds={state.vowels.secondsLeft}
            running={state.vowels.running && !paused}
            total={state.settings.missingVowelsSeconds}
          />
        )}
      </header>

      {/*
        A warning, not a gate. The host may well be part-way through setting up
        with the projector still off, and a match that refused to start would
        only be in the way. What it must never do is let a whole question go by
        before anyone notices the room has been looking at nothing.
      */}
      {projector.status !== 'live' && (
        <p className={styles.warning}>
          {t('host.warning')}
          <button type="button" className="btn btn--primary" onClick={projector.open}>
            <span className="key">P</span>
            {t('setup.player.open')}
          </button>
        </p>
      )}

      <main className={styles.stage} data-scroll={state.phase === 'setup' || undefined}>
        {state.phase === 'setup' && (
          <Setup
            {...rounds}
            companions={companions}
            projector={projector}
            soundTest={{
              playing: soundTest,
              toggle: () => setSoundTest((playing) => !playing),
            }}
          />
        )}
        {state.phase === 'intro' && <HostIntro {...rounds} />}
        {(state.phase === 'connections' || state.phase === 'sequences') && (
          <HostClueSet {...rounds} />
        )}
        {state.phase === 'wall' && <HostWall {...rounds} />}
        {state.phase === 'missingVowels' && <HostVowels {...rounds} />}
        {state.phase === 'tiebreak' && <HostTiebreak {...rounds} />}
        {state.phase === 'final' && <FinalScores state={state} onExit={onExit} />}
      </main>

      {state.phase !== 'setup' && state.phase !== 'final' && (
        <Scoreboard state={state} dispatch={dispatch} />
      )}

      {testMode && state.phase !== 'setup' && !hostBarHidden && (
        <TestModeBar state={state} dispatch={dispatch} />
      )}

      {!hostBarHidden && (
        <HostBar
          controls={controls}
          isFullscreen={isFullscreen}
          muted={muted}
          /* Offered for the whole of a round that has a clock and greyed while
             that clock is off, so it never moves under the host's hand. */
          pause={
            state.clueSet || state.wall || state.vowels
              ? { paused, disabled: !canPause, onToggle: togglePause }
              : null
          }
          onToggleFullscreen={toggleFullscreen}
          onToggleMute={() => setMuted((value) => !value)}
          onExit={onExit}
        />
      )}
    </div>
  )
}

/** Whether the room is actually watching, in the corner of the host's eye. */
function ProjectorChip({ projector }: { projector: ReturnType<typeof useProjector> }) {
  const label =
    projector.status === 'live'
      ? t('host.chip.live')
      : projector.status === 'waiting'
        ? t('host.chip.waiting')
        : t('host.chip.off')

  return (
    <span className={styles.chip} data-live={projector.status === 'live' || undefined}>
      {label}
    </span>
  )
}
