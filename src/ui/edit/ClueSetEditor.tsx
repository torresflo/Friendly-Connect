import { glyphLabel } from '@/engine/glyphs'
import type { Clue, GameFile } from '@/engine/schema'
import { Glyph } from '../components/Glyph'
import type { UpdateFn } from '../routes/Editor'
import { ClueInput } from './ClueInput'
import styles from './edit.module.css'

/**
 * Rounds 1 and 2. Six cards, each pinned to a hieroglyph. Sequences shows
 * three clues plus the fourth the team has to name.
 */
export function ClueSetEditor({
  round,
  game,
  update,
}: {
  round: 'connections' | 'sequences'
  game: GameFile
  update: UpdateFn
}) {
  const isSequence = round === 'sequences'
  const puzzles = game.rounds[round]

  const setClue = (puzzleIndex: number, clueIndex: number, clue: Clue) => {
    update((draft) => {
      const target = draft.rounds[round][puzzleIndex]
      if (target) target.clues[clueIndex] = clue
    })
  }

  return (
    <div className={styles.section}>
      <header className={styles.sectionHead}>
        <h2>{isSequence ? 'Sequences' : 'Connections'}</h2>
        <p className="muted">
          {isSequence
            ? 'Three clues, and what comes fourth. Worth 5, 3 or 2 points depending on how many clues the team needed.'
            : 'Four clues and what links them. Worth 5, 3, 2 or 1 point depending on how many clues the team needed.'}
        </p>
      </header>

      <div className={styles.grid}>
        {puzzles.map((puzzle, index) => (
          <article key={puzzle.id} className={`panel ${styles.card}`}>
            <header className={styles.cardHead}>
              <Glyph id={puzzle.glyph} size="sm" />
              <h3>{glyphLabel(puzzle.glyph)}</h3>
            </header>

            {puzzle.clues.map((clue, clueIndex) => (
              <ClueInput
                key={clueIndex}
                clue={clue}
                label={`Clue ${clueIndex + 1}`}
                placeholder={clueIndex === 0 ? 'The hardest clue first' : undefined}
                onChange={(next) => setClue(index, clueIndex, next)}
              />
            ))}

            {isSequence && 'fourth' in puzzle && (
              <ClueInput
                clue={puzzle.fourth}
                label="What comes fourth"
                placeholder="Revealed after the answer"
                onChange={(next) =>
                  update((draft) => {
                    const target = draft.rounds.sequences[index]
                    if (target) target.fourth = next
                  })
                }
              />
            )}

            <div className="field">
              <label>Answer</label>
              <input
                className="input"
                value={puzzle.answer}
                placeholder={isSequence ? 'They are… in order' : 'They are all…'}
                onChange={(event) =>
                  update((draft) => {
                    const target = draft.rounds[round][index]
                    if (target) target.answer = event.target.value
                  })
                }
              />
            </div>

            <div className="field">
              <label>Host notes (optional)</label>
              <input
                className="input"
                value={puzzle.notes ?? ''}
                placeholder="Accept also…"
                onChange={(event) =>
                  update((draft) => {
                    const target = draft.rounds[round][index]
                    if (target) target.notes = event.target.value || undefined
                  })
                }
              />
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}
