import styles from './host.module.css'

/**
 * The host's crib, as the host reads it. It exists on this screen and on no
 * other - `ui/play/` never renders `notes`, and neither does a phone.
 *
 * A note is written as lines (see `ui/edit/NotesField.tsx`), and lines are what
 * a host glances at mid-question, so they are kept: blank lines fall away,
 * dashed lines become bullets, and everything else is its own line. Nothing
 * here is stored - the note is one string in the file, exactly as it was.
 */
export function HostNotes({ notes }: { notes: string | undefined }) {
  const blocks = notesBlocks(notes)
  if (blocks.length === 0) return null

  return (
    <div className={styles.notes}>
      {blocks.map((block, index) =>
        block.kind === 'list' ? (
          <ul key={index}>
            {block.lines.map((line, lineIndex) => (
              <li key={lineIndex}>{line}</li>
            ))}
          </ul>
        ) : (
          <p key={index}>{block.lines[0]}</p>
        ),
      )}
    </div>
  )
}

type NotesBlock = { kind: 'list' | 'line'; lines: string[] }

const BULLET = /^[-*•]\s+/

/**
 * Lines, with consecutive bullets gathered into one list so a four-item note
 * reads as a list rather than as four stray dashes.
 */
export function notesBlocks(notes: string | undefined): NotesBlock[] {
  const blocks: NotesBlock[] = []

  for (const raw of (notes ?? '').split('\n')) {
    const line = raw.trim()
    if (line === '') continue

    if (BULLET.test(line)) {
      const last = blocks[blocks.length - 1]
      const text = line.replace(BULLET, '')
      if (last?.kind === 'list') last.lines.push(text)
      else blocks.push({ kind: 'list', lines: [text] })
    } else {
      blocks.push({ kind: 'line', lines: [line] })
    }
  }

  return blocks
}
