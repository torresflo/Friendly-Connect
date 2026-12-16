import { useEffect, useRef, type ReactNode } from 'react'
import type { Clue } from '@/engine/schema'
import { t } from '@/i18n'
import { GrowingTextarea } from './GrowingTextarea'
import styles from './edit.module.css'

/**
 * One clue field. Which field it is - a line of text, a picture, a sound - is
 * the *question's* business: the kind arrives on the clue and this component
 * never changes it, so there is no selector here. The one on the card above
 * sets all of them at once.
 *
 * Media is embedded as a data URL so the game file stays a single portable
 * artefact - hence the size warning.
 *
 * A picture or a sound also gets a caption: the line the board lays over it
 * when the answer goes up, naming the thing the room was being asked to
 * recognise. Words need none - a word clue is already read.
 *
 * A caption stays one line - it is a name, and the board lays it over a clue
 * card that is already full. The clue itself does not: it is what the room
 * reads, and it is written here the way it will be read there, newlines
 * included.
 */

const MAX_EMBED_BYTES = 2_000_000

export function ClueInput({
  clue,
  label,
  placeholder,
  onChange,
  handle,
}: {
  clue: Clue
  label: string
  placeholder?: string
  onChange: (clue: Clue) => void
  /** A drag grip, when the clues of this question can be reordered. */
  handle?: ReactNode
}) {
  const fileInput = useRef<HTMLInputElement>(null)
  const noFile = clue.kind !== 'text' && clue.dataUrl === ''

  // The browser's own file field remembers its file: once the clue is cleared
  // it would still name it, and choosing the same one again would do nothing.
  useEffect(() => {
    if (noFile && fileInput.current) fileInput.current.value = ''
  }, [noFile])

  const handleFile = async (file: File | undefined) => {
    if (!file) return
    if (file.size > MAX_EMBED_BYTES) {
      alert(
        t('editor.media.tooBig', {
          size: (file.size / 1_000_000).toFixed(1),
          max: MAX_EMBED_BYTES / 1_000_000,
        }),
      )
      return
    }
    const dataUrl = await readAsDataUrl(file)
    // The caption survives a swapped file: re-cropping a photograph does not
    // change what it is a photograph of, and retyping the line is a chore.
    const caption = clue.kind === 'text' ? undefined : clue.caption
    onChange(
      clue.kind === 'audio'
        ? { kind: 'audio', dataUrl, caption }
        : { kind: 'image', dataUrl, caption },
    )
  }

  const setCaption = (caption: string) => {
    if (clue.kind === 'text') return
    // Blank is "no caption", not an empty one - the board draws nothing for it
    // and the file carries nothing either.
    onChange({ ...clue, caption: caption === '' ? undefined : caption })
  }

  return (
    <div className={styles.clue}>
      <div className={styles.clueHead}>
        <label>{label}</label>
        {handle}
      </div>

      {/* Several lines if the clue wants them: the board keeps the breaks
          exactly where they are written and sets the clue smaller to make
          room, so a couplet or a date under a name is a clue like any other.
          The box grows to fit rather than scrolling, because a clue is only
          worth checking if the writer can see all of it. */}
      {clue.kind === 'text' && (
        <GrowingTextarea
          value={clue.text}
          placeholder={placeholder}
          label={label}
          onChange={(text) => onChange({ kind: 'text', text })}
        />
      )}

      {clue.kind !== 'text' && (
        <div className={styles.media}>
          <input
            ref={fileInput}
            type="file"
            accept={clue.kind === 'image' ? 'image/*' : 'audio/*'}
            aria-label={label}
            onChange={(event) => void handleFile(event.target.files?.[0])}
          />
          {clue.dataUrl ? (
            clue.kind === 'image' ? (
              <img className={styles.mediaPreview} src={clue.dataUrl} alt="" />
            ) : (
              <audio src={clue.dataUrl} controls />
            )
          ) : (
            <span className="faint">{t('editor.media.none')}</span>
          )}

          <input
            className="input"
            value={clue.caption ?? ''}
            aria-label={t('editor.media.caption', { label })}
            placeholder={
              clue.kind === 'image'
                ? t('editor.media.caption.image')
                : t('editor.media.caption.audio')
            }
            onChange={(event) => setCaption(event.target.value)}
          />
        </div>
      )}
    </div>
  )
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}
