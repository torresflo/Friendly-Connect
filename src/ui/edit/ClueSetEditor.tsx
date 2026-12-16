import { glyphName } from '@/i18n/names'
import { t, type MessageKey } from '@/i18n'
import {
  CLUE_KINDS,
  blankClueBody,
  clueBody,
  clueIsEmpty,
  cluesOf,
  fourthClue,
  type Clue,
  type ClueBodies,
  type ClueKind,
  type ConnectionPuzzle,
  type GameFile,
  type SequencePuzzle,
} from '@/engine/schema'
import { Glyph } from '../components/Glyph'
import { clueWords, setClueWords, type QuestionText } from '@/storage/questionText'
import type { UpdateFn } from '../routes/Editor'
import { ClueInput } from './ClueInput'
import { NotesField } from './NotesField'
import { QuestionButtons } from './QuestionButtons'
import { moveItem, useReorder } from './useReorder'
import styles from './edit.module.css'

/** What the kind selector calls each kind, in the order it offers them. */
const KIND_KEYS: Record<ClueKind, MessageKey> = {
  text: 'editor.kind.text',
  image: 'editor.kind.image',
  audio: 'editor.kind.audio',
}

/** The four stored clues of a question, Sequences' fourth among them. */
const bodiesOf = (puzzle: ConnectionPuzzle | SequencePuzzle): ClueBodies[] =>
  'fourth' in puzzle ? [...puzzle.clues, puzzle.fourth] : [...puzzle.clues]

/**
 * Rounds 1 and 2. Six cards, each pinned to a hieroglyph. Sequences shows
 * three clues plus the fourth the team has to name.
 *
 * The kind is asked once, at the top of the card, because it belongs to the
 * question and not to the clues: a question is four pictures or four phrases,
 * never three of one and one of the other. Switching it swaps every field on
 * the card at once, which is also why it asks first if there is anything in
 * them - a sentence cannot be carried over into a photograph.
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
      // The kind is the card's, so a clue can only ever be written back into a
      // question of its own kind. `as` because TypeScript cannot see that.
      if (!target || target.kind !== clue.kind) return
      ;(target.clues as ClueBodies[])[clueIndex] = clueBody(clue)
    })
  }

  const setFourth = (puzzleIndex: number, clue: Clue) => {
    update((draft) => {
      const target = draft.rounds.sequences[puzzleIndex]
      if (!target || target.kind !== clue.kind) return
      target.fourth = clueBody(clue) as typeof target.fourth
    })
  }

  const setKind = (puzzleIndex: number, kind: ClueKind) => {
    const puzzle = puzzles[puzzleIndex]
    if (!puzzle || puzzle.kind === kind) return

    const written = [...puzzle.clues, ...('fourth' in puzzle ? [puzzle.fourth] : [])]
    if (
      written.some((clue) => !clueIsEmpty(clue)) &&
      !confirm(
        t('editor.confirmKind', { kind: t(KIND_KEYS[kind]).toLowerCase() }),
      )
    ) {
      return
    }

    // A whole new puzzle rather than a patched one: the kind and the clues move
    // together, which is the union's whole point. The two rounds differ only in
    // how many blanks that is, and whether there is a fourth.
    const blank = () => blankClueBody(kind)
    update((draft) => {
      if (round === 'sequences') {
        const target = draft.rounds.sequences[puzzleIndex]
        if (!target) return
        draft.rounds.sequences[puzzleIndex] = {
          ...target,
          kind,
          clues: [blank(), blank(), blank()],
          fourth: blank(),
        } as SequencePuzzle
      } else {
        const target = draft.rounds.connections[puzzleIndex]
        if (!target) return
        draft.rounds.connections[puzzleIndex] = {
          ...target,
          kind,
          clues: [blank(), blank(), blank(), blank()],
        } as ConnectionPuzzle
      }
    })
  }

  // The card keeps its kind: pasted onto pictures or music, the clues land in
  // the captions and the files stay.
  const paste = (puzzleIndex: number, question: QuestionText) => {
    update((draft) => {
      const target = draft.rounds[round][puzzleIndex]
      if (!target) return
      bodiesOf(target).forEach((body, i) => setClueWords(body, question.clues[i] ?? ''))
      target.answer = question.answer
      target.notes = question.notes
    })
  }

  // Everything that was written, files included. The card keeps its
  // hieroglyph and its kind.
  const clear = (puzzleIndex: number) => {
    update((draft) => {
      const target = draft.rounds[round][puzzleIndex]
      if (!target) return
      for (const body of bodiesOf(target)) {
        setClueWords(body, '')
        if ('dataUrl' in body) body.dataUrl = ''
      }
      target.answer = ''
      target.notes = undefined
    })
  }

  return (
    <div className={styles.section}>
      <header className={styles.sectionHead}>
        <h2>{isSequence ? t('round.sequences.title') : t('round.connections.title')}</h2>
        <p className="muted">
          {isSequence
            ? t('editor.sequences.help')
            : t('editor.connections.help')}
        </p>
      </header>

      <div className={styles.grid}>
        {puzzles.map((puzzle, index) => (
          <article key={puzzle.id} className={`panel ${styles.card}`}>
            <header className={styles.cardHead}>
              <Glyph id={puzzle.glyph} size="sm" />
              <h3>{glyphName(puzzle.glyph)}</h3>
              <select
                className={styles.kind}
                value={puzzle.kind}
                aria-label={t('editor.clueType', { name: glyphName(puzzle.glyph) })}
                onChange={(event) => setKind(index, event.target.value as ClueKind)}
              >
                {CLUE_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {t(KIND_KEYS[kind])}
                  </option>
                ))}
              </select>
              <QuestionButtons
                name={glyphName(puzzle.glyph)}
                question={{
                  clues: bodiesOf(puzzle).map(clueWords),
                  answer: puzzle.answer,
                  notes: puzzle.notes,
                }}
                hasMedia={puzzle.kind !== 'text' && bodiesOf(puzzle).some((body) => !clueIsEmpty(body))}
                onPaste={(question) => paste(index, question)}
                onClear={() => clear(index)}
              />
            </header>

            <ClueList
              puzzle={puzzle}
              sortable={!isSequence}
              onClue={(clueIndex, next) => setClue(index, clueIndex, next)}
              onMove={(from, to) =>
                update((draft) => {
                  const target = draft.rounds[round][index]
                  if (target) moveItem(target.clues as ClueBodies[], from, to)
                })
              }
            />

            {isSequence && 'fourth' in puzzle && (
              <ClueInput
                clue={fourthClue(puzzle)}
                label={t('editor.fourth')}
                placeholder={t('editor.fourth.placeholder')}
                onChange={(next) => setFourth(index, next)}
              />
            )}

            <div className="field">
              <label>{t('editor.answer')}</label>
              <input
                className="input"
                value={puzzle.answer}
                placeholder={
                  isSequence
                    ? t('editor.answer.sequences.placeholder')
                    : t('editor.answer.connections.placeholder')
                }
                onChange={(event) =>
                  update((draft) => {
                    const target = draft.rounds[round][index]
                    if (target) target.answer = event.target.value
                  })
                }
              />
            </div>

            <NotesField
              id={`${puzzle.id}-notes`}
              value={puzzle.notes}
              onChange={(next) =>
                update((draft) => {
                  const target = draft.rounds[round][index]
                  if (target) target.notes = next
                })
              }
            />
          </article>
        ))}
      </div>
    </div>
  )
}

/** The clues of one card; in Connections they can be dragged into a new order. */
function ClueList({
  puzzle,
  sortable,
  onClue,
  onMove,
}: {
  puzzle: ConnectionPuzzle | SequencePuzzle
  sortable: boolean
  onClue: (clueIndex: number, clue: Clue) => void
  onMove: (from: number, to: number) => void
}) {
  const { itemProps, handle } = useReorder(`clue-${puzzle.id}`, onMove)
  return (
    <>
      {cluesOf(puzzle).map((clue, clueIndex) => (
        <div key={clueIndex} data-reorder-item {...(sortable ? itemProps(clueIndex) : {})}>
          <ClueInput
            clue={clue}
            label={t('editor.clue', { n: clueIndex + 1 })}
            placeholder={clueIndex === 0 ? t('editor.clue.first.placeholder') : undefined}
            handle={sortable ? handle(clueIndex, t('editor.clue.move', { n: clueIndex + 1 })) : undefined}
            onChange={(next) => onClue(clueIndex, next)}
          />
        </div>
      ))}
    </>
  )
}
