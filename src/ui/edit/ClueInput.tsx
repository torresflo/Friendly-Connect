import type { Clue } from '@/engine/schema'
import styles from './edit.module.css'

/**
 * One clue field. Text is the default; the kind selector switches to a file
 * picker for the show's picture and music questions. Media is embedded as a
 * data URL so the game file stays a single portable artefact - hence the size
 * warning.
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
  const handleKind = (kind: Clue['kind']) => {
    if (kind === clue.kind) return
    if (kind === 'text') onChange({ kind: 'text', text: '' })
    else if (kind === 'image') onChange({ kind: 'image', dataUrl: '' })
    else onChange({ kind: 'audio', dataUrl: '' })
  }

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
        <select
          className={styles.kind}
          value={clue.kind}
          onChange={(event) => handleKind(event.target.value as Clue['kind'])}
          aria-label={`${label} type`}
        >
          <option value="text">Text</option>
          <option value="image">Picture</option>
          <option value="audio">Music</option>
        </select>
      </div>

      {clue.kind === 'text' && (
        <input
          className="input"
          value={clue.text}
          placeholder={placeholder}
          onChange={(event) => onChange({ kind: 'text', text: event.target.value })}
        />
      )}

      {clue.kind !== 'text' && (
        <div className={styles.media}>
          <input
            type="file"
            accept={clue.kind === 'image' ? 'image/*' : 'audio/*'}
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
