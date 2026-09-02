import { useLayoutEffect, useRef } from 'react'
import styles from './edit.module.css'

/**
 * A text field that takes as many lines as it is given.
 *
 * Everything a host writes for the room to read can run to more than one line
 * - a crib is a list of what else to accept, a clue may be a couplet, a lyric
 * or a date under a name - so the fields for all of them are textareas that
 * grow to fit rather than single-line boxes that scroll sideways. A field the
 * writer cannot see the whole of is a field they cannot check.
 *
 * It grows rather than scrolls, and it cannot be dragged: the height is
 * whatever the text needs, so a handle would only ever fight the effect below.
 */
export function GrowingTextarea({
  id,
  className,
  value,
  onChange,
  placeholder,
  label,
  rows = 1,
  onFocus,
  onBlur,
}: {
  id?: string
  /** Extra classes, for a field that wants a floor of its own. */
  className?: string
  value: string
  onChange: (next: string) => void
  placeholder?: string
  /** The accessible name, where no `<label>` points at the field. */
  label?: string
  /** How tall it starts, before anything is typed. */
  rows?: number
  onFocus?: () => void
  onBlur?: () => void
}) {
  const ref = useRef<HTMLTextAreaElement>(null)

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
    <textarea
      id={id}
      ref={ref}
      className={`input ${styles.growing} ${className ?? ''}`}
      rows={rows}
      value={value}
      placeholder={placeholder}
      aria-label={label}
      onFocus={onFocus}
      onBlur={onBlur}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}
