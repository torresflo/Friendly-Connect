import { useEffect, useMemo } from 'react'
import { ROUND_THEME } from '@/assets/manifest'
import { GLYPH_IDS, glyphLabel } from '@/engine/glyphs'
import { puzzleFor } from '@/engine/machine/clueSet'
import { cluePoints, maxClues } from '@/engine/scoring'
import type { Clue, SequencePuzzle } from '@/engine/schema'
import { ClueCard } from '../components/ClueCard'
import { Glyph, GlyphButton } from '../components/Glyph'
import { useHostControls, type HostControl } from './HostBar'
import { Countdown } from './Scoreboard'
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
   * The theme belongs to the question, not the round: it starts with the first
   * clue - the same moment the clock does - and follows the clock from there,
   * so pausing the clock pauses the music too.
   */
  const round = clueSet?.round
  const glyph = stage?.kind === 'revealing' ? stage.glyph : undefined
  const clockStarted = stage?.kind === 'revealing' && stage.revealed > 0
  const running = clueSet?.running ?? false

  useEffect(() => {
    if (!round || !glyph || !clockStarted) return
    sound.playTheme(ROUND_THEME[round])
    return () => sound.stopTheme()
  }, [round, glyph, clockStarted, sound])

  useEffect(() => {
    if (!clockStarted) return
    if (running) sound.resumeTheme()
    else sound.pauseTheme()
  }, [clockStarted, running, sound])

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
        const next = cluePoints(clueSet.round, Math.max(stage.revealed, 1))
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
            id: 'correct',
            label: `Correct (+${next})`,
            hotkey: 'c',
            tone: 'good',
            disabled: stage.revealed === 0,
            onPress: () => dispatch({ type: 'CORRECT' }),
          },
          {
            id: 'wrong',
            label: 'Wrong / out of time',
            hotkey: 'x',
            tone: 'danger',
            disabled: stage.revealed === 0,
            onPress: () => dispatch({ type: 'WRONG' }),
          },
          {
            id: 'timer',
            label: clueSet.running ? 'Pause clock' : 'Start clock',
            hotkey: 't',
            onPress: () => dispatch({ type: 'TOGGLE_TIMER' }),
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

  const activeName =
    stage.kind === 'bonus'
      ? state.teams[clueSet.activeTeam === 0 ? 1 : 0].name
      : state.teams[clueSet.activeTeam].name

  if (stage.kind === 'picking') {
    return (
      <div className={styles.picker}>
        <p className={styles.prompt}>
          <strong>{activeName}</strong>, choose a hieroglyph
        </p>
        <div className={styles.glyphGrid}>
          {GLYPH_IDS.map((glyph, index) => (
            <GlyphButton
              key={glyph}
              id={glyph}
              index={index}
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

  // The clock rides on the newest clue, where the team is looking.
  const timerIndex = stage.kind === 'revealing' && showing > 0 ? showing - 1 : -1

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
      <div className={styles.questionTop}>
        <div className={styles.glyphTag}>
          <Glyph id={stage.glyph} size="sm" />
          <span>{glyphLabel(stage.glyph)}</span>
        </div>
        <p className={styles.turn}>
          {stage.kind === 'bonus' ? 'Bonus for ' : ''}
          <strong>{activeName}</strong>
        </p>
        <Countdown
          seconds={clueSet.secondsLeft}
          running={clueSet.running}
          total={state.settings.clueSetSeconds}
        />
      </div>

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
                  points={cluePoints(clueSet.round, showing)}
                />
              )}
            </div>
            <ClueCard clue={cell.clue} state={cell.state} index={index} />
          </div>
        ))}
      </div>

      {stage.kind === 'bonus' && (
        <p className={styles.bonusNote}>
          Over to <strong>{activeName}</strong> for one bonus point.
        </p>
      )}

      {revealAnswer && (
        <div className={styles.answer}>
          <p className="eyebrow">Answer</p>
          <p className={styles.answerText}>{puzzle.answer}</p>
          {puzzle.notes && <p className={`muted ${styles.notes}`}>{puzzle.notes}</p>}
          <p className={styles.awarded}>
            {stage.awardedTo === null
              ? 'No points'
              : `${stage.awarded} point${stage.awarded === 1 ? '' : 's'} to ${state.teams[stage.awardedTo].name}`}
          </p>
        </div>
      )}
    </div>
  )
}

/**
 * The clock as it appears on the newest clue: a bar draining left to right,
 * labelled with what the question is worth if the team answers right now.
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
  const fraction = total > 0 ? Math.max(0, Math.min(1, seconds / total)) : 0

  return (
    <div
      className={styles.timer}
      data-paused={!running || undefined}
      data-urgent={(seconds <= 10 && seconds > 0) || undefined}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={seconds}
      aria-label="Time left on this question"
    >
      <div className={styles.timerFill} style={{ width: `${fraction * 100}%` }} />
      <span className={styles.timerLabel}>
        {points} {points === 1 ? 'point' : 'points'}
      </span>
    </div>
  )
}
