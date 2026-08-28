import type { Clue } from '@/engine/schema'
import styles from './edit.module.css'

/**
 * One clue field. Which field it is - a line of text, a picture, a sound - is
 * the *question's* business: the kind arrives on the clue and this component
 * never changes it, so there is no selector here. The one on the card above
 * sets all of them at once.
 *
 * Media is embedded as a data URL so the game file stays a single portable
 * artefact - hence the size warning.
 */

const MAX_EMBED_BYTES = 2_000_000

export function ClueInput({
  clue,
  label,
  placeholder,
  onChange,
}: {
  clue: Clue
  label: string
  placeholder?: string
  onChange: (clue: Clue) => void
}) {
  const handleFile = async (file: File | undefined) => {
    if (!file) return
    if (file.size > MAX_EMBED_BYTES) {
      alert(
        `That file is ${(file.size / 1_000_000).toFixed(1)} MB. Keep embedded media under ` +
          `${MAX_EMBED_BYTES / 1_000_000} MB so the game file stays portable.`,
      )
      return
    }
    const dataUrl = await readAsDataUrl(file)
    onChange(clue.kind === 'audio' ? { kind: 'audio', dataUrl } : { kind: 'image', dataUrl })
  }

  return (
    <div className={styles.clue}>
      <div className={styles.clueHead}>
        <label>{label}</label>
      </div>

      {clue.kind === 'text' && (
        <input
          className="input"
          value={clue.text}
          placeholder={placeholder}
          aria-label={label}
          onChange={(event) => onChange({ kind: 'text', text: event.target.value })}
        />
      )}

      {clue.kind !== 'text' && (
        <div className={styles.media}>
          <input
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
            <span className="faint">No file chosen</span>
          )}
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
