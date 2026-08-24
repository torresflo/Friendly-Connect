import { useEffect, useMemo, useRef, useState } from 'react'
import { musicFile } from '@/assets/manifest'
import { GLYPH_IDS } from '@/engine/glyphs'
import { puzzleFor } from '@/engine/machine/clueSet'
import { BONUS_POINTS, cluePoints, maxClues } from '@/engine/scoring'
import type { Clue, SequencePuzzle } from '@/engine/schema'
import { ClueCard } from '../components/ClueCard'
import { GlyphButton } from '../components/Glyph'
import { useHostControls, type HostControl } from './HostBar'
import type { RoundProps } from '../routes/Play'
import styles from './ClueSetRound.module.css'

/**
 * Rounds 1 and 2. One component, because on screen they differ only in how
 * many cards there are and whether the last one is a "?" the team must name.
 */
export function ClueSetRound({ state, dispatch, sound, setControls }: RoundProps) {
  const clueSet = state.clueSet
  const stage = clueSet?.stage

  /*
   * The music belongs to the question, not the round, and it is as long as the
   * clock is - the track is picked by `clueSetSeconds`. It starts with the
   * first clue, the same beat the clock does, and is then left alone: running
   * out of time does not cut it off, because the track is meant to arrive at
   * its own end at about the same moment. Only a buzz, or the question being
   * handed on, stops it early.
   */
  const seconds = state.settings.clueSetSeconds
  const questionMusic = stage?.kind === 'revealing' && stage.revealed > 0

  useEffect(() => {
    if (!questionMusic) return
    sound.playMusic(musicFile(seconds))
    return () => sound.stopMusic()
  }, [questionMusic, seconds, sound])

  /*
   * Cues fire on what changed, not on what the stage is now, so a re-render -
   * every tick of the clock is one - stays silent. The board speaks when a
   * clue lands, when the team buzzes, and when the last hidden card turns
   * over: either the buzz was right and the answer is going up, or it was not
   * and the opposition is being shown the lot for its bonus point.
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

    if (now.kind === 'revealing' && now.revealed > previous.revealed) sound.play('clue')
    if (now.kind === 'buzzed' && previous.kind !== 'buzzed') sound.play('buzzer')
    const boardWasHalfUp = previous.kind === 'revealing' || previous.kind === 'buzzed'
    if (boardWasHalfUp && (now.kind === 'bonus' || now.kind === 'answer')) {
      sound.play('clues-complete')
    }
  }, [stage, sound])

  const controls = useMemo<HostControl[]>(() => {
    if (!clueSet || !stage) return []

    switch (stage.kind) {
      case 'picking':
        return [
          {
            id: 'pick-hint',
            label: 'Pick a hieroglyph (1-6)',
            onPress: () => {},
            disabled: true,
          },
        ]

      case 'revealing': {
        const limit = maxClues(clueSet.round)
        const worth = cluePoints(clueSet.round, Math.max(stage.revealed, 1))
        return [
          {
            id: 'reveal',
            label: stage.revealed === 0 ? 'Reveal first clue' : 'Next clue',
            hotkey: ' ',
            tone: 'primary',
            disabled: stage.revealed >= limit,
            onPress: () => dispatch({ type: 'REVEAL_NEXT' }),
          },
          {
            id: 'buzz',
            label: clueSet.secondsLeft === 0 ? 'Out of time' : `Buzz (+${worth})`,
            hotkey: 'b',
            tone: 'good',
            disabled: stage.revealed === 0 || clueSet.secondsLeft === 0,
            onPress: () => dispatch({ type: 'BUZZ', team: clueSet.activeTeam }),
          },
          {
            id: 'wrong',
            label: 'Out of time / pass',
            hotkey: 'x',
            tone: 'danger',
            disabled: stage.revealed === 0,
            onPress: () => dispatch({ type: 'WRONG' }),
          },
        ]
      }

      case 'buzzed': {
        // One shot: the only stage that can hand out the question's points.
        const worth = cluePoints(clueSet.round, stage.revealed)
        return [
          {
            id: 'correct',
            label: `Correct (+${worth})`,
            hotkey: 'c',
            tone: 'good',
            onPress: () => dispatch({ type: 'CORRECT' }),
          },
          {
            id: 'wrong',
            label: 'Wrong',
            hotkey: 'x',
            tone: 'danger',
            onPress: () => dispatch({ type: 'WRONG' }),
          },
        ]
      }

      case 'bonus':
        return [
          {
            id: 'bonus-correct',
            label: 'Bonus correct (+1)',
            hotkey: 'c',
            tone: 'good',
            onPress: () => dispatch({ type: 'CORRECT' }),
          },
          {
            id: 'bonus-wrong',
            label: 'No bonus',
            hotkey: 'x',
            tone: 'danger',
            onPress: () => dispatch({ type: 'WRONG' }),
          },
        ]

      case 'answer':
        return [
          {
            id: 'next',
            label: 'Next question',
            hotkey: ' ',
            tone: 'primary',
            onPress: () => dispatch({ type: 'NEXT_QUESTION' }),
          },
        ]
    }
  }, [clueSet, stage, dispatch])

  useHostControls(setControls, controls)

  if (!clueSet || !stage) return null

  if (stage.kind === 'picking') {
    return (
      <div className={styles.picker}>
        <p className={styles.prompt}>
          <strong>{state.teams[clueSet.activeTeam].name}</strong>, choose a hieroglyph
        </p>
        <div className={styles.glyphGrid}>
          {GLYPH_IDS.map((glyph) => (
            <GlyphButton
              key={glyph}
              id={glyph}
              taken={clueSet.taken.includes(glyph)}
              disabled={false}
              onPick={() => dispatch({ type: 'PICK_GLYPH', glyph })}
            />
          ))}
        </div>
      </div>
    )
  }

  const puzzle = puzzleFor(state.game, clueSet.round, stage.glyph)
  if (!puzzle) return <p className="muted">That puzzle is missing from the game file.</p>

  const isSequence = clueSet.round === 'sequences'
  const fourth = isSequence ? (puzzle as SequencePuzzle).fourth : undefined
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
      clue: puzzle.clues[i],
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
                    running={clueSet.running}
                    points={timerPoints}
                  />
                )}
              </div>
              <ClueCard clue={cell.clue} state={cell.state} index={index} />
            </div>
          ))}
        </div>

        {revealAnswer && (
          <div className="answer-plate">
            <p className="answer-plate__text">{puzzle.answer}</p>
            {puzzle.notes && <p className={`muted ${styles.notes}`}>{puzzle.notes}</p>}
          </div>
        )}
      </div>
    </div>
  )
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
      aria-label="Time left on this question"
    >
      <div className={styles.timerFill} style={{ width: `${fraction * 100}%` }} />
      <span className={styles.timerLabel}>
        {points} {points === 1 ? 'Point' : 'Points'}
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
