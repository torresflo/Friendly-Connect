import { GLYPH_IDS, glyphLabel } from '@/engine/glyphs'
import { puzzleFor } from '@/engine/machine/clueSet'
import { cluePoints, maxClues } from '@/engine/scoring'
import {
  cluesOf,
  fourthClue,
  type Clue,
  type ClueSetPuzzle,
  type SequencePuzzle,
} from '@/engine/schema'
import { Glyph, GlyphButton } from '../components/Glyph'
import { HostNotes } from './HostNotes'
import type { HostRoundProps } from './HostRoundProps'
import styles from './host.module.css'

/**
 * Rounds 1 and 2, as the host reads them.
 *
 * Nothing here is held back. Every clue is on the page from the moment the
 * question opens, with the ones the room can see marked and the ones still to
 * come dimmed, and the answer and the host's notes sit under them the whole
 * time. The board that reveals things one at a time is the other window's job.
 */
export function HostClueSet({ state, dispatch }: HostRoundProps) {
  const clueSet = state.clueSet
  const stage = clueSet?.stage
  if (!clueSet || !stage) return null

  if (stage.kind === 'picking') {
    return (
      <div className={styles.panel}>
        <p className="eyebrow">
          {state.teams[clueSet.activeTeam].name} picks · keys 1-6
        </p>
        <div className={styles.pickList}>
          {GLYPH_IDS.map((glyph, index) => {
            const puzzle = puzzleFor(state.game, clueSet.round, glyph)
            const taken = clueSet.taken.includes(glyph)
            return (
              <div key={glyph} className={styles.pickRow} data-taken={taken || undefined}>
                <span className={styles.pickKey}>{index + 1}</span>
                <div className={styles.pickGlyph}>
                  <GlyphButton
                    id={glyph}
                    taken={taken}
                    disabled={false}
                    onPick={() => dispatch({ type: 'PICK_GLYPH', glyph })}
                  />
                </div>
                <div className={styles.pickText}>
                  <span className={styles.pickName}>{glyphLabel(glyph)}</span>
                  {/* The answer, so the host knows what each pick costs them. */}
                  <span className={styles.pickAnswer}>{puzzle?.answer ?? '—'}</span>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  const puzzle = puzzleFor(state.game, clueSet.round, stage.glyph)
  if (!puzzle) return <p className="muted">That puzzle is missing from the game file.</p>

  const isSequence = clueSet.round === 'sequences'
  const limit = maxClues(clueSet.round)
  // The answer stage puts the whole board up, exactly as the room sees it.
  const showing = stage.kind === 'answer' ? limit : stage.revealed

  return (
    <div className={styles.panel}>
      <header className={styles.questionHead}>
        <Glyph id={stage.glyph} size="md" />
        <div>
          <p className="eyebrow">{glyphLabel(stage.glyph)}</p>
          <p className={styles.stageLine}>{stageLine(state, stage.kind)}</p>
        </div>
      </header>

      <ol className={styles.clueList}>
        {cluesOf(puzzle).map((clue, index) => (
          <li
            key={index}
            className={styles.clueRow}
            data-shown={index < showing || undefined}
            data-newest={index === showing - 1 || undefined}
          >
            <span className={styles.cluePoints}>{cluePoints(clueSet.round, index + 1)}</span>
            <span className={styles.clueText}>{clueLabel(clue)}</span>
          </li>
        ))}

        {/* Sequences never puts its fourth on the board - the team has to say
            it - so it is listed apart, as the thing being asked for. */}
        {isSequence && (
          <li className={styles.clueRow} data-fourth>
            <span className={styles.cluePoints}>?</span>
            <span className={styles.clueText}>
              {clueLabel(fourthClue(puzzle as SequencePuzzle))}
            </span>
          </li>
        )}
      </ol>

      <div className={styles.answerBlock}>
        <p className="eyebrow">Answer</p>
        <p className={styles.answerText}>{puzzle.answer}</p>
        <HostNotes notes={notesOf(puzzle)} />
      </div>
    </div>
  )
}

function notesOf(puzzle: ClueSetPuzzle): string | undefined {
  return puzzle.notes
}

/**
 * A clue as one line of text, whatever kind it is. A picture or a track is
 * named by its caption - the same line the board lays over it at the answer,
 * which is exactly what the host needs to read a clue they cannot see.
 */
function clueLabel(clue: Clue | undefined): string {
  if (!clue) return '—'
  if (clue.kind === 'text') return clue.text
  const kind = clue.kind === 'image' ? 'image' : 'audio'
  return clue.caption ? `[${kind}] ${clue.caption}` : `[${kind}]`
}

/** What is happening, in the host's words. */
function stageLine(state: HostRoundProps['state'], kind: string): string {
  const clueSet = state.clueSet
  if (!clueSet) return ''
  const active = state.teams[clueSet.activeTeam].name
  const other = state.teams[clueSet.activeTeam === 0 ? 1 : 0].name

  switch (kind) {
    case 'revealing':
      return `${active} on the clock`
    case 'buzzed':
      return `${active} buzzed - one answer`
    case 'bonus':
      return `${other} on the bonus`
    case 'answer':
      return 'Answer is up'
    default:
      return ''
  }
}
