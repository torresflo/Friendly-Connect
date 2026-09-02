import { useState } from 'react'
import { GrowingTextarea } from './GrowingTextarea'
import styles from './edit.module.css'

/**
 * The host's crib, wherever it is written. Rounds 1 and 2 hang one under the
 * answer and the wall hangs one under each connection, and both are the same
 * field, so both are this component.
 *
 * A note is a list rather than a sentence - what else to accept, what to
 * reject, why the connection works - so the box takes as many lines as it is
 * given and grows to fit them instead of scrolling a single line sideways.
 * That growing is `GrowingTextarea`, which every multi-line field in the
 * editor shares; what is this component's own is the label, the hint, and the
 * rule that a cleared note leaves the file. A line starting with a dash comes
 * out as a bullet on the host screen; see `ui/host/HostNotes.tsx`, which is
 * the only thing that reads the shape back.
 */
export function NotesField({
  id,
  value,
  onChange,
  label = 'Host notes (optional)',
  placeholder = 'Accept also…',
}: {
  id?: string
  value: string | undefined
  onChange: (next: string | undefined) => void
  label?: string
  placeholder?: string
}) {
  // A game carries twenty of these fields, so the convention is spelled out in
  // the one being written and nowhere else - twenty copies of the same sentence
  // would be the clutter this component exists to undo.
  const [focused, setFocused] = useState(false)

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <GrowingTextarea
        id={id}
        className={styles.notesInput}
        rows={2}
        value={value ?? ''}
        placeholder={placeholder}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        // Cleared, the note leaves the file rather than being stored blank.
        onChange={(next) => onChange(next || undefined)}
      />
      {focused && (
        <p className={`faint ${styles.notesHint}`}>
          One thought per line. Start a line with “-” to make it a bullet.
        </p>
      )}
    </div>
  )
}
