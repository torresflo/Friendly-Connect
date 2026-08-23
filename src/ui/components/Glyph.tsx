import { useState } from 'react'
import { glyphImage } from '@/assets/manifest'
import { glyphLabel, type GlyphId } from '@/engine/glyphs'
import styles from './Glyph.module.css'

/**
 * A hieroglyph. The image comes from public/assets/glyphs via the manifest;
 * until those files exist (or if one fails to load) it falls back to the
 * hieroglyph's name, so the picker is always usable.
 */
export function Glyph({ id, size = 'md' }: { id: GlyphId; size?: 'sm' | 'md' | 'lg' }) {
  const [failed, setFailed] = useState(false)

  if (failed) {
    return (
      <span className={`${styles.fallback} ${styles[size]}`} aria-hidden="true">
        {glyphLabel(id)}
      </span>
    )
  }

  return (
    <img
      className={`${styles.image} ${styles[size]}`}
      src={glyphImage[id]}
      alt=""
      onError={() => setFailed(true)}
      draggable={false}
    />
  )
}

/** The pickable button in rounds 1 and 2. */
export function GlyphButton({
  id,
  index,
  taken,
  disabled,
  onPick,
}: {
  id: GlyphId
  index: number
  taken: boolean
  disabled: boolean
  onPick: () => void
}) {
  return (
    <button
      type="button"
      className={styles.button}
      data-taken={taken || undefined}
      disabled={taken || disabled}
      onClick={onPick}
      title={glyphLabel(id)}
    >
      <span className={styles.number}>{index + 1}</span>
      <Glyph id={id} size="lg" />
      <span className={styles.name}>{glyphLabel(id)}</span>
    </button>
  )
}
