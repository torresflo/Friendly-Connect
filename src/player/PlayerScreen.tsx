import { useEffect, useState } from 'react'
import { SOUND_TEST_MUSIC } from '@/assets/manifest'
import { JoinCodes } from '@/companion/JoinCodes'
import { t, useLang } from '@/i18n'
import { roundTitle } from '@/i18n/names'
import { ClueSetRound } from '@/ui/play/ClueSetRound'
import { FinalScores } from '@/ui/play/FinalScores'
import { MissingVowelsRound } from '@/ui/play/MissingVowelsRound'
import { RoundIntro } from '@/ui/play/RoundIntro'
import { Countdown, Scoreboard } from '@/ui/play/Scoreboard'
import { TiebreakRound } from '@/ui/play/TiebreakRound'
import { WallRound } from '@/ui/play/WallRound'
import { useFullscreen } from '@/ui/hooks/useFullscreen'
import { useHotkeys } from '@/ui/hooks/useHotkeys'
import { useSound } from '@/ui/hooks/useSound'
import { usePlayerLink } from './usePlayerLink'
import type { ScreenChannel } from './channel'
import styles from './PlayerScreen.module.css'

/**
 * The board the room sees.
 *
 * It is the same layout play mode has always had, with everything the host
 * needs taken off it: no host bar, no key hints, no test-mode jumper, no score
 * steppers, and nothing anywhere that can be pressed. The host notes that used
 * to sit under the answer are gone too - they are the host's crib, and this
 * screen is pointed at the audience.
 *
 * It is also the window with the speakers. Every round still owns its own music
 * and cues; those effects simply run here now, fired by the snapshots arriving
 * from the host rather than by a local dispatch.
 */
export function PlayerScreen({
  session,
  makeChannel,
}: {
  /** Test seam. In the app this comes from the URL hash. */
  session?: string | null
  /** Test seam, the same one `useProjector` takes. */
  makeChannel?: () => ScreenChannel
}) {
  useLang()
  const link = usePlayerLink(session, makeChannel)
  const { toggle: toggleFullscreen, request: requestFullscreen } = useFullscreen()

  /*
   * A window opened by script carries no user activation, so audio will not
   * play in it until someone touches it. One press of the splash below buys
   * both: the sounds unlock and the board goes full screen in the same gesture.
   * Nothing gates the sound hook on it - until the press there is no board
   * mounted to ask for a track.
   */
  const [started, setStarted] = useState(false)
  /* A pause holds the sound the way a mute does: a bed is as long as its clock,
     so it has to stop and pick up again with it. */
  const paused = link.state?.paused ?? false
  const sound = useSound(link.muted || paused)

  /*
   * The only key this window binds. The host cannot put another window into
   * full screen for it, so the room's screen has to keep that one affordance
   * for itself. It draws no hint for it: nothing on this board is a control.
   */
  useHotkeys({ f: toggleFullscreen }, started)

  /* Nothing plays over the setup card, a round's title card or the final
     scores, the same rule the single screen had. Music belongs to a clock, and
     none of the three has one. */
  const phase = link.state?.phase
  const inRound =
    phase !== undefined && phase !== 'setup' && phase !== 'intro' && phase !== 'final'
  useEffect(() => {
    if (!inRound) sound.stopMusic()
  }, [inRound, sound])

  /*
   * The one exception: the host testing the speakers from the setup screen.
   * Looped, so there is time to walk over and turn a knob. It waits for the
   * splash, because the browser refuses audio before that press and nothing retries it.
   *
   * Stopped in the cleanup, which React runs before any new effect: if test
   * mode jumps straight into a round, its music starts after this stops.
   */
  const testingSound =
    started && link.status === 'live' && phase === 'setup' && link.soundTest
  useEffect(() => {
    if (!testingSound) return
    sound.playMusic(SOUND_TEST_MUSIC, { loop: true })
    return sound.stopMusic
  }, [testingSound, sound])

  if (!started) {
    return (
      <div className={styles.splash}>
        <p className="eyebrow">Friendly Connect</p>
        <h1 className={styles.splashTitle}>{t('setup.player.title')}</h1>
        <p className="muted">
          {t('player.splash.hint')}
        </p>
        <button
          type="button"
          className="btn btn--primary btn--lg"
          onClick={() => {
            setStarted(true)
            requestFullscreen()
          }}
        >
          {t('player.start')}
        </button>
        <p className="faint">{t('player.splash.sound')}</p>
      </div>
    )
  }

  const state = link.state
  if (!state || link.status !== 'live') {
    return (
      <div className={styles.splash}>
        <p className="eyebrow">Friendly Connect</p>
        <h1 className={styles.splashTitle}>
          {link.status === 'ended' ? t('player.ended') : t('player.waiting')}
        </h1>
        {link.status !== 'ended' && (
          <p className="muted">{t('player.follows')}</p>
        )}
      </div>
    )
  }

  const title =
    state.phase === 'setup'
      ? state.game.title
      : state.phase === 'final'
        ? t('title.final')
        : // The title card below is already saying which round it is, and
          // saying it far louder than the header can.
          state.phase === 'intro'
          ? t('title.comingUp')
          : roundTitle(state.phase)

  const rounds = { state, sound, hover: link.hover }

  return (
    <div className={styles.board}>
      <header className={styles.top}>
        <p className="eyebrow">{title}</p>
        <div className="spacer" />
        {/* The clocks hang here, exactly where they always have: on the round's
            own line rather than over the clues. The picker has none. */}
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

      <main className={styles.stage}>
        {state.phase === 'setup' && (
          <div className={styles.waiting} data-joining={link.join ? '' : undefined}>
            <h1 className={styles.gameTitle}>{state.game.title}</h1>
            <p className={styles.versus}>
              {state.teams[0].name} <span className="muted">{t('player.versus')}</span> {state.teams[1].name}
            </p>
            <p className={styles.firstUp}>{t('player.playsFirst', { team: state.teams[state.setupFirst].name })}</p>
            {/* Only once the host has turned devices on. Setting up is when the
                teams are pairing, and the codes go when the match starts - the
                board needs the room after that. */}
            {link.join && (
              <JoinCodes
                room={link.join.room}
                origin={link.join.origin}
                teamNames={[state.teams[0].name, state.teams[1].name]}
              />
            )}
          </div>
        )}
        {state.phase === 'intro' && <RoundIntro {...rounds} />}
        {(state.phase === 'connections' || state.phase === 'sequences') && (
          <ClueSetRound {...rounds} />
        )}
        {state.phase === 'wall' && <WallRound {...rounds} />}
        {state.phase === 'missingVowels' && <MissingVowelsRound {...rounds} />}
        {state.phase === 'tiebreak' && <TiebreakRound {...rounds} />}
        {state.phase === 'final' && <FinalScores state={state} />}
      </main>

      {state.phase !== 'setup' && state.phase !== 'final' && <Scoreboard state={state} />}
    </div>
  )
}
