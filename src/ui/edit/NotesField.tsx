import { useLayoutEffect, useRef, useState } from 'react'
import styles from './edit.module.css'

/**
 * The host's crib, wherever it is written. Rounds 1 and 2 hang one under the
 * answer and the wall hangs one under each connection, and both are the same
 * field, so both are this component.
 *
 * A note is a list rather than a sentence - what else to accept, what to
 * reject, why the connection works - so the box takes as many lines as it is
 * given and grows to fit them instead of scrolling a single line sideways. A
 * line starting with a dash comes out as a bullet on the host screen; see
 * `ui/host/HostNotes.tsx`, which is the only thing that reads the shape back.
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
  const ref = useRef<HTMLTextAreaElement>(null)
  // A game carries twenty of these fields, so the convention is spelled out in
  // the one being written and nowhere else - twenty copies of the same sentence
  // would be the clutter this component exists to undo.
  const [focused, setFocused] = useState(false)

  // Grow to fit on every change, including the ones that arrive from outside -
  // an import, or a jump between sections reusing the same box. Height goes
  // back to auto first so deleting a line shrinks it again, and jsdom, which
  // measures nothing, is left with the `rows` fallback.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    if (el.scrollHeight > 0) {
      const border = el.offsetHeight - el.clientHeight
      el.style.height = `${el.scrollHeight + border}px`
    }
  }, [value])

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id}
        ref={ref}
        className={`input ${styles.notesInput}`}
        rows={2}
        value={value ?? ''}
        placeholder={placeholder}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        // Cleared, the note leaves the file rather than being stored blank.
        onChange={(event) => onChange(event.target.value || undefined)}
      />
      {focused && (
        <p className={`faint ${styles.notesHint}`}>
          One thought per line. Start a line with “-” to make it a bullet.
        </p>
      )}
    </div>
  )
}
