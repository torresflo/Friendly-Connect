import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { ROUND_THEME } from '@/assets/manifest'
import { useCompanions } from '@/companion/useCompanions'
import { GLYPH_IDS, WALL_GLYPHS } from '@/engine/glyphs'
import { initMatch, matchReducer, ROUND_TITLES } from '@/engine/machine/match'
import type { MatchAction, MatchState, RoundId } from '@/engine/machine/types'
import type { GameFile } from '@/engine/schema'
import { useCountdown } from '../hooks/useCountdown'
import { useFullscreen } from '../hooks/useFullscreen'
import { useHotkeys, type HotkeyMap } from '../hooks/useHotkeys'
import { useSound } from '../hooks/useSound'
import { ClueSetRound } from '../play/ClueSetRound'
import { FinalScores } from '../play/FinalScores'
import { HostBar, type HostControl } from '../play/HostBar'
import { MissingVowelsRound } from '../play/MissingVowelsRound'
import { Countdown, Scoreboard } from '../play/Scoreboard'
import { Setup } from '../play/Setup'
import { TestModeBar } from '../play/TestMode'
import { WallRound } from '../play/WallRound'
import styles from './Play.module.css'

/**
 * Play mode. Owns the match state and the wiring the engine deliberately does
 * not: the clock's heartbeat, keyboard shortcuts, sound and fullscreen.
 *
 * Every round component receives `state` and `dispatch` and returns the host
 * controls it wants in the bottom bar, so the bar and the hotkeys stay in one
 * place instead of being reinvented per round.
 */
export function Play({
  game,
  onExit,
  makeTransport,
}: {
  game: GameFile
  onExit: () => void
  /**
   * How to reach the companion relay. Left out in the app, which means a real
   * WebSocket; supplied by tests so the host and a device can be wired
   * together without a socket. The same seam `DeviceApp` takes.
   */
  makeTransport?: Parameters<typeof useCompanions>[2]
}) {
  const [state, dispatch] = useReducer(matchReducer, game, (g) => initMatch(g))
  const [hostBarHidden, setHostBarHidden] = useState(false)
  const [muted, setMuted] = useState(false)
  const { isFullscreen, toggle: toggleFullscreen } = useFullscreen()
  const sound = useSound(muted)
  /* Opens no socket until the host asks for phones, so a match without them
     touches the network exactly as much as it did before: not at all. */
  const companions = useCompanions(state, dispatch, makeTransport)

  const testMode = state.testMode

  /* The engine owns the countdown; this only decides when a second passes. */
  const running =
    state.clueSet?.running || state.wall?.running || state.vowels?.running || false
  const tick = useCallback(() => dispatch({ type: 'TICK' }), [])
  useCountdown(running, tick)

  /*
   * Each round announces itself when it opens - except rounds 1 and 2, whose
   * theme belongs to the question rather than the round, so ClueSetRound
   * starts, pauses and stops it itself.
   */
  const roundKey = state.phase
  useEffect(() => {
    if (roundKey === 'connections' || roundKey === 'sequences') return
    const theme = ROUND_THEME[roundKey as RoundId]
    if (theme) sound.playTheme(theme)
    else sound.stopTheme()
  }, [roundKey, sound])

  /* Whichever clock is live, expiry gets a cue. */
  const secondsLeft =
    state.clueSet?.secondsLeft ?? state.wall?.secondsLeft ?? state.vowels?.secondsLeft ?? null
  const previousSeconds = useRef<number | null>(null)
  useEffect(() => {
    if (previousSeconds.current !== null && previousSeconds.current > 0 && secondsLeft === 0) {
      sound.play('timer-end')
    }
    previousSeconds.current = secondsLeft
  }, [secondsLeft, sound])

  const [controls, setControls] = useState<HostControl[]>([])

  const roundProps = { state, dispatch, sound, setControls }

  /* Hotkeys the round components declare, plus the global ones. */
  const hotkeys = useMemo<HotkeyMap>(() => {
    const map: HotkeyMap = {
      f: toggleFullscreen,
      h: () => setHostBarHidden((hidden) => !hidden),
      m: () => setMuted((value) => !value),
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
  }, [controls, onExit, state.clueSet?.stage.kind, state.wall?.stage, testMode, toggleFullscreen])

  useHotkeys(hotkeys)

  const title =
    state.phase === 'setup'
      ? 'Set up'
      : state.phase === 'final'
        ? 'Final scores'
        : ROUND_TITLES[state.phase]

  return (
    <div className={styles.board} data-hidden-bar={hostBarHidden || undefined}>
      <header className={styles.top}>
        <p className="eyebrow">{title}</p>
        <div className="spacer" />
        {muted && <span className={styles.flag}>Muted</span>}
        {/* Rounds 1 and 2 hang their clock here rather than over the clues, so
            the board itself is nothing but cards. The picker has no clock. */}
        {state.clueSet && state.clueSet.stage.kind !== 'picking' && (
          <Countdown
            seconds={state.clueSet.secondsLeft}
            running={state.clueSet.running}
            total={state.settings.clueSetSeconds}
          />
        )}
        {/* The wall's clock hangs in the same place, on the round's own line. */}
        {state.wall && state.wall.stage !== 'picking' && (
          <Countdown
            seconds={state.wall.secondsLeft}
            running={state.wall.running}
            total={state.settings.wallSeconds}
          />
        )}
        {/* Round 4 runs one clock for the whole round, category cards
            included, so it is up here from the moment the round opens. */}
        {state.vowels && (
          <Countdown
            seconds={state.vowels.secondsLeft}
            running={state.vowels.running}
            total={state.settings.missingVowelsSeconds}
          />
        )}
      </header>

      <main className={styles.stage} data-scroll={state.phase === 'setup' || undefined}>
        {state.phase === 'setup' && <Setup {...roundProps} companions={companions} />}
        {(state.phase === 'connections' || state.phase === 'sequences') && (
          <ClueSetRound {...roundProps} />
        )}
        {state.phase === 'wall' && <WallRound {...roundProps} />}
        {state.phase === 'missingVowels' && <MissingVowelsRound {...roundProps} />}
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
          onToggleFullscreen={toggleFullscreen}
          onToggleMute={() => setMuted((value) => !value)}
          onExit={onExit}
        />
      )}
    </div>
  )
}

export type RoundProps = {
  state: MatchState
  dispatch: (action: MatchAction) => void
  sound: ReturnType<typeof useSound>
  setControls: (controls: HostControl[]) => void
}
