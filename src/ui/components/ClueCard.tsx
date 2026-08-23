import type { Clue } from '@/engine/schema'
import styles from './ClueCard.module.css'

/**
 * One clue cell. Handles all three clue kinds, plus the two placeholder
 * states: a hidden clue (a blank card) and the Sequences fourth slot (a "?").
 */
export function ClueCard({
  clue,
  state,
  index,
}: {
  clue?: Clue
  /** hidden: not yet revealed. question: the Sequences 4th slot. */
  state: 'hidden' | 'shown' | 'question'
  index: number
}) {
  if (state !== 'shown' || !clue) {
    return (
      <div className={styles.card} data-state={state}>
        <span className={styles.placeholder}>{state === 'question' ? '?' : ''}</span>
      </div>
    )
  }

  return (
    <div className={styles.card} data-state="shown" style={{ animationDelay: `${index * 40}ms` }}>
      {clue.kind === 'text' && <span className={styles.text}>{clue.text}</span>}

      {clue.kind === 'image' && (
        <img className={styles.image} src={clue.dataUrl} alt={clue.alt ?? ''} />
      )}

      {clue.kind === 'audio' && (
        <div className={styles.audio}>
          {clue.label && <span className={styles.audioLabel}>{clue.label}</span>}
          <audio src={clue.dataUrl} controls preload="auto" />
        </div>
      )}
    </div>
  )
}
