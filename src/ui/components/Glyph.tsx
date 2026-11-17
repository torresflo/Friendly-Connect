import { useState } from 'react'
import { glyphImage } from '@/assets/manifest'
import { type GlyphId } from '@/engine/glyphs'
import { glyphName } from '@/i18n/names'
import styles from './Glyph.module.css'

/**
 * A hieroglyph. The image comes from public/assets/glyphs via the manifest;
 * until those files exist (or if one fails to load) it falls back to the
 * hieroglyph's name, so the picker is always usable.
 */
export function Glyph({
  id,
  size = 'md',
}: {
  id: GlyphId
  size?: 'sm' | 'md' | 'lg' | 'fill'
}) {
  const [failed, setFailed] = useState(false)

  if (failed) {
    return (
      <span className={`${styles.fallback} ${styles[size]}`} aria-hidden="true">
        {glyphName(id)}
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

/**
 * The same face on the projected board, where nothing is pickable. It keeps the
 * plate and the greyed-out `data-taken` look so the room sees exactly the
 * picker the host is working from - it just is not a button.
 */
export function GlyphTile({
  id,
  taken,
  hovered = false,
}: {
  id: GlyphId
  taken: boolean
  /** The host's pointer is over this one on their screen. */
  hovered?: boolean
}) {
  return (
    <div
      className={`${styles.button} ${styles.tile}`}
      data-taken={taken || undefined}
      data-hovered={(hovered && !taken) || undefined}
      role="img"
      aria-label={glyphName(id)}
    >
      <Glyph id={id} size="fill" />
    </div>
  )
}

/** The pickable button, on the host screen. */
export function GlyphButton({
  id,
  taken,
  disabled,
  onPick,
  onHover,
}: {
  id: GlyphId
  taken: boolean
  disabled: boolean
  onPick: () => void
  /** Told when the pointer or keyboard focus enters (the id) or leaves (null). */
  onHover?: (id: GlyphId | null) => void
}) {
  return (
    <button
      type="button"
      className={styles.button}
      data-taken={taken || undefined}
      disabled={taken || disabled}
      onClick={onPick}
      onMouseEnter={() => onHover?.(id)}
      onMouseLeave={() => onHover?.(null)}
      onFocus={() => onHover?.(id)}
      onBlur={() => onHover?.(null)}
      title={glyphName(id)}
      aria-label={glyphName(id)}
    >
      <Glyph id={id} size="fill" />
    </button>
  )
}
