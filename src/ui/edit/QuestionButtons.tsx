import { useEffect, useState } from 'react'
import { t } from '@/i18n'
import { formatQuestion, parseQuestion, type QuestionText } from '@/storage/questionText'
import styles from './edit.module.css'

const COPIED_MS = 1500

/**
 * Copy, paste and clear for one question. The same buttons sit on every card of
 * rounds 1 and 2 and on every connection of a wall, and what one copies any
 * other can paste, as plain text: see `storage/questionText.ts` for the layout.
 */
export function QuestionButtons({
  name,
  question,
  hasMedia = false,
  onPaste,
  onClear,
}: {
  /** Which question this is, for the buttons' accessible names. */
  name: string
  question: QuestionText
  /** A picture or sound is something to clear, though no text shows it. */
  hasMedia?: boolean
  onPaste: (next: QuestionText) => void
  onClear: () => void
}) {
  const [copied, setCopied] = useState(false)
  const text = formatQuestion(question)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      alert(t('editor.copy.failed'))
    }
  }

  const paste = async () => {
    let next: QuestionText | null = null
    try {
      next = parseQuestion(await navigator.clipboard.readText())
    } catch {
      // Refused, or a browser without a clipboard to read: same advice as none.
    }
    if (!next) {
      alert(t('editor.paste.failed'))
      return
    }
    if (text !== '' && text !== formatQuestion(next) && !confirm(t('editor.paste.confirm', { name }))) {
      return
    }
    onPaste(next)
  }

  return (
    <div className={styles.questionButtons}>
      <button
        type="button"
        className="btn btn--ghost btn--sm"
        aria-label={t('editor.copy.label', { name })}
        disabled={text === ''}
        onClick={() => void copy()}
      >
        {copied ? t('editor.copied') : t('editor.copy')}
      </button>
      <button
        type="button"
        className="btn btn--ghost btn--sm"
        aria-label={t('editor.paste.label', { name })}
        onClick={() => void paste()}
      >
        {t('editor.paste')}
      </button>
      <button
        type="button"
        className="btn btn--ghost btn--sm"
        aria-label={t('editor.clear.label', { name })}
        disabled={text === '' && !hasMedia}
        onClick={() => {
          if (confirm(t('editor.clear.confirm', { name }))) onClear()
        }}
      >
        {t('editor.clear')}
      </button>
    </div>
  )
}
