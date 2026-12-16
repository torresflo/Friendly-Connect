import { useEffect, useRef, useState } from 'react'
import { musicFile } from '@/assets/manifest'
import { t } from '@/i18n'
import { GLYPH_IDS } from '@/engine/glyphs'
import { puzzleFor } from '@/engine/machine/clueSet'
import { answerCards, BONUS_POINTS, cluePoints, maxClues } from '@/engine/scoring'
import {
  answerClues,
  cluesOf,
  fourthClue,
  type Clue,
  type SequencePuzzle,
} from '@/engine/schema'
import { ClueCard } from '../components/ClueCard'
import { GlyphTile } from '../components/Glyph'
import type { RoundProps } from './RoundProps'
import styles from './ClueSetRound.module.css'

/**
 * Rounds 1 and 2. One component, because on screen they differ only in how
 * many cards there are and whether the last one is a "?" the team must name.
 *
 * This is the projected board: it shows and it sounds, and nothing on it can
 * be pressed. The buttons that used to be here are on the host screen.
 */
export function ClueSetRound({ state, sound, hover }: RoundProps) {
  const clueSet = state.clueSet
  const stage = clueSet?.stage

  /*
   * Which question is up, needed before the effects rather than after them,
   * because whether a bed plays under it turns on what kind of question it is.
   */
  const puzzle =
    clueSet && stage && stage.kind !== 'picking'
      ? puzzleFor(state.game, clueSet.round, stage.glyph)
      : undefined
  const isMusicQuestion = puzzle?.kind === 'audio'

  /*
   * The music belongs to the question, not the round, and it is as long as the
   * clock is - the track is picked by `clueSetSeconds`. It starts with the
   * first clue, the same beat the clock does, and is then left alone: running
   * out of time does not cut it off, because the track is meant to arrive at
   * its own end at about the same moment. Only a buzz, or the question being
   * handed on, stops it early.
   *
   * A question whose clues *are* music gets none of it. There the clue is the
   * thing to listen to, and a bed under it would be two tracks at once.
   */
  const seconds = state.settings.clueSetSeconds
  const questionMusic = !isMusicQuestion && stage?.kind === 'revealing' && stage.revealed > 0

  useEffect(() => {
    if (!questionMusic) return
    sound.playMusic(musicFile(seconds))
    return () => sound.stopMusic()
  }, [questionMusic, seconds, sound])

  /*
   * The clue itself, on those questions. `clueSet.audio` names the live clue;
   * everything that changes it - a reveal, a buzz, the clock running out, the
   * host asking for one on the pass or once the answer is up - arrives here as
   * a different track or as none, and the cleanup is what stops whatever was
   * playing. Which is also the whole of "a new clue stops the one before it":
   * the effect re-runs and its cleanup goes first, and nothing else ever stops
   * a track.
   *
   * The clue is looked up among the cards the *answer* shows rather than among
   * the clues that were revealed, because on Sequences the last of them is the
   * fourth - never played until the answer is up, and then playable like any
   * other. `press` is in the deps and not the lookup: asking twice for the
   * clue already up is the same track, and re-running the effect is what makes
   * the second ask start it again rather than do nothing.
   */
  const live = clueSet?.audio
  const clueTrack =
    isMusicQuestion && live?.playing ? audioSource(answerClues(puzzle)[live.index]) : null
  const press = live?.press ?? 0

  useEffect(() => {
    if (!clueTrack) return
    sound.playClue(clueTrack)
    return () => sound.stopClue()
  }, [clueTrack, press, sound])

  /*
   * Cues fire on what changed, not on what the stage is now, so a re-render -
   * every tick of the clock is one - stays silent. The board speaks when a
   * clue lands, when the team buzzes, and when the last hidden card turns
   * over: either the buzz was right and the answer is going up, or it was not
   * and the opposition is being shown the lot for its bonus point.
   *
   * It speaks once more, before any of that: a question whose clues are music
   * says so as it opens. The room has to know the next thing it hears is a
   * clue rather than a bed, and the pick is the moment to say it - the first
   * clue arriving is too late to be a warning about the first clue.
   */
  const before = useRef<{ kind: string; revealed: number } | null>(null)
  useEffect(() => {
    if (!stage) {
      before.current = null
      return
    }
    const now = { kind: stage.kind, revealed: stage.kind === 'picking' ? 0 : stage.revealed }
    const previous = before.current
    before.current = now
    if (!previous) return

    if (now.kind === 'revealing' && previous.kind === 'picking' && isMusicQuestion) {
      sound.play('music-question')
    }
    if (now.kind === 'revealing' && now.revealed > previous.revealed) sound.play('clue')
    if (now.kind === 'buzzed' && previous.kind !== 'buzzed') sound.play('buzzer')
    const boardWasHalfUp = previous.kind === 'revealing' || previous.kind === 'buzzed'
    if (boardWasHalfUp && (now.kind === 'bonus' || now.kind === 'answer')) {
      sound.play('clues-complete')
    }
  }, [isMusicQuestion, stage, sound])

  /*
   * How many cards were already face-up when this reveal began, which is where
   * the new ones start counting their stagger from. Cards are only ever added,
   * left to right, so the count of them is also the index of the first new one.
   *
   * It is written in an effect rather than during the render that reads it:
   * the render needs the board as it was a beat ago, and a ref written where
   * it is read would be updated twice under StrictMode and hand the second
   * render a board that already contains the cards about to turn.
   */
  const shown = shownCount(clueSet, stage)
  const wasShowing = useRef(0)
  useEffect(() => {
    wasShowing.current = shown
  }, [shown])

  if (!clueSet || !stage) return null

  if (stage.kind === 'picking') {
    return (
      <div className={styles.picker}>
        <p className={styles.prompt}>
          <strong>{state.teams[clueSet.activeTeam].name}</strong>
          {t('play.chooseGlyph')}
        </p>
        <div className={styles.glyphGrid}>
          {GLYPH_IDS.map((glyph) => (
            <GlyphTile
              key={glyph}
              id={glyph}
              taken={clueSet.taken.includes(glyph)}
              hovered={hover === glyph}
            />
          ))}
        </div>
      </div>
    )
  }

  if (!puzzle) return <p className="muted">{t('host.puzzleMissing')}</p>

  const isSequence = clueSet.round === 'sequences'
  const clues = cluesOf(puzzle)
  const fourth = isSequence ? fourthClue(puzzle as SequencePuzzle) : undefined
  const showing = stage.kind === 'answer' ? maxClues(clueSet.round) : stage.revealed
  const revealAnswer = stage.kind === 'answer'

  /*
   * The points plate rides on the newest clue, where the team is looking, and
   * stays there for the whole question - through the buzz, where its value is
   * now frozen, and through the bonus, where the board is full and only the
   * bonus point is left. It goes away when the answer does.
   *
   * The Sequences bonus is the exception: the board is already full and what
   * the opposition has to produce is the "?", so the plate sits on that cell -
   * index maxClues, one past the clue cards.
   */
  const bonusNamesTheFourth = isSequence && stage.kind === 'bonus'
  const timerIndex =
    revealAnswer || showing === 0
      ? -1
      : bonusNamesTheFourth
        ? maxClues(clueSet.round)
        : showing - 1
  const timerPoints =
    stage.kind === 'bonus' ? BONUS_POINTS : cluePoints(clueSet.round, showing)

  // Sequences always shows four cells: three clues and the "?" to be named.
  const cells: { clue?: Clue; state: 'hidden' | 'shown' | 'question' }[] = []
  for (let i = 0; i < maxClues(clueSet.round); i++) {
    cells.push({
      clue: clues[i],
      state: i < showing ? 'shown' : 'hidden',
    })
  }
  if (isSequence) {
    cells.push(
      revealAnswer
        ? { clue: fourth, state: 'shown' }
        : { state: showing > 0 ? 'question' : 'hidden' },
    )
  }

  return (
    <div className={styles.question}>
      {/* Cards and answer travel as one block so the answer lands directly
          under the clues rather than at the foot of the screen. */}
      <div className={styles.board}>
        <div className={styles.cards} data-count={cells.length}>
          {cells.map((cell, index) => (
            <div key={index} className={styles.cell}>
              {/* The slot is always there so every card hangs from the same line. */}
              <div className={styles.timerSlot}>
                {index === timerIndex && (
                  <ClueTimer
                    seconds={clueSet.secondsLeft}
                    total={state.settings.clueSetSeconds}
                    running={clueSet.running && !state.paused}
                    points={timerPoints}
                  />
                )}
              </div>
              {/* The answer going up is what un-mutes a picture or a track:
                  until then the room is meant to be working out what it is. */}
              <ClueCard
                clue={cell.clue}
                state={cell.state}
                stagger={Math.max(0, index - wasShowing.current)}
                explain={revealAnswer}
              />
            </div>
          ))}
        </div>

        {/* The answer, and only the answer. `puzzle.notes` is the host's crib -
            what else to accept, why the connection works - and this board is
            projected at the room, so notes stay on the host screen. */}
        {revealAnswer && (
          <div className="answer-plate">
            <p className="answer-plate__text">{puzzle.answer}</p>
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * How many cards are face-up on the board right now - clue cards plus, once
 * the answer is up, the Sequences fourth. It is what the stagger counts from,
 * and it has to be knowable before the round decides whether it is drawing a
 * question at all, so it takes the state rather than the laid-out cells.
 */
function shownCount(
  clueSet: RoundProps['state']['clueSet'],
  stage: NonNullable<RoundProps['state']['clueSet']>['stage'] | undefined,
): number {
  if (!clueSet || !stage || stage.kind === 'picking') return 0
  if (stage.kind !== 'answer') return stage.revealed
  return answerCards(clueSet.round)
}

/** The file behind a clue, when there is one to play. */
function audioSource(clue: Clue | undefined): string | null {
  return clue?.kind === 'audio' ? clue.dataUrl : null
}

/**
 * The clock as it appears on the newest clue: a bar filling the plate left to
 * right, labelled with what the question is worth if the team answers right
 * now. It keeps its colours the whole way down - the number on the plate is
 * what the host is reading, not the shade behind it.
 *
 * The bar is driven by a 1s linear CSS transition, which only starts once the
 * width changes - so aiming it at the *current* second leaves it a second
 * behind the clock all the way down, stalled for the first second and still
 * short of the end when the clock reads zero. Aiming it at where the clock
 * will be a second from now instead makes the transition itself the animation,
 * and the bar and the number arrive together.
 */
function ClueTimer({
  seconds,
  total,
  running,
  points,
}: {
  seconds: number
  total: number
  running: boolean
  points: number
}) {
  /*
   * A transition needs a value to move *from*, so the first paint has to be
   * the bar's real position and the target can only land a frame later. This
   * also re-anchors the bar to the truth whenever the plate hops to a new
   * clue, since that remounts it mid-question.
   */
  const [primed, setPrimed] = useState(false)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setPrimed(true))
    return () => cancelAnimationFrame(frame)
  }, [])

  const fraction = timerFillFraction(seconds, total, running && primed)

  return (
    <div
      className={styles.timer}
      data-paused={!running || undefined}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={seconds}
      aria-label={t('play.timeLeft')}
    >
      <div className={styles.timerFill} style={{ width: `${fraction * 100}%` }} />
      <span className={styles.timerLabel}>
        {t('play.points', { count: points })}
      </span>
    </div>
  )
}

/**
 * How much of the plate the bar covers: the share of the clock already spent,
 * so it is empty as the question opens and full as the clock reads zero.
 *
 * `ahead` aims it at the end of the second now under way rather than at the
 * start of it, which is what lets the 1s transition track real time instead of
 * trailing a second behind it. It is off whenever the clock is not moving, so
 * a paused or finished bar sits on the honest position.
 */
export function timerFillFraction(seconds: number, total: number, ahead: boolean): number {
  if (total <= 0) return 0
  const spent = clamp(total - seconds, 0, total)
  const target = ahead ? Math.min(total, spent + 1) : spent
  return target / total
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}
