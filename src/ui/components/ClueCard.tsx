import { useState } from 'react'
import { AUDIO_CLUE_IMAGE } from '@/assets/manifest'
import { t } from '@/i18n'
import type { Clue } from '@/engine/schema'
import { FitText } from './FitText'
import styles from './ClueCard.module.css'

/**
 * One clue cell. Handles all three clue kinds, plus the two placeholder
 * states: a hidden clue (a blank card) and the Sequences fourth slot (a "?").
 *
 * `explain` is the answer going up. A picture or a piece of music only ever
 * said what it was to whoever recognised it, so at that moment its caption is
 * laid over it and the media goes soft behind - the caption is what there is
 * left to read, and a photograph at full contrast under it is competition. A
 * word clue never explains: reading it *was* getting it, so there is nothing
 * to add and nothing to blur.
 */
export function ClueCard({
  clue,
  state,
  stagger = 0,
  explain = false,
}: {
  clue?: Clue
  /** hidden: not yet revealed. question: the Sequences 4th slot. */
  state: 'hidden' | 'shown' | 'question'
  /**
   * How many other cards turn over ahead of this one, in *this* reveal - not
   * where the card sits on the board. Several cards can land together, and a
   * row of them turning in unison reads as one shape changing rather than four
   * clues arriving, so each waits on the one before it. Counting from the
   * card's board position instead would charge the fourth clue of a question
   * three delays it never earned, and a clue revealed on its own would sit
   * blank while the room waited for a queue that was not there.
   */
  stagger?: number
  /** The answer is up: name the picture or the track over it. */
  explain?: boolean
}) {
  if (state !== 'shown' || !clue) {
    return (
      <div className={styles.card} data-state={state}>
        <span className={styles.placeholder}>{state === 'question' ? '?' : ''}</span>
      </div>
    )
  }

  // Only media is ever captioned, and only once there is a caption written.
  const caption = clue.kind === 'text' ? undefined : clue.caption
  const explained = explain && Boolean(caption)

  return (
    <div
      className={styles.card}
      data-state="shown"
      style={{ animationDelay: `${stagger * STAGGER_MS}ms` }}
    >
      {/* Fitted rather than sized: the card is a fixed box, and a clue may
          be several lines of it. `FitText` measures against this card. */}
      {clue.kind === 'text' && <FitText text={clue.text} className={styles.text} />}

      {/* Alt stays empty on purpose: the picture *is* the clue, so describing
          it in the markup would hand the question away. What it was is the
          caption below, which arrives with the answer. */}
      {clue.kind === 'image' && (
        <img className={styles.image} src={clue.dataUrl} alt="" data-soft={explained || undefined} />
      )}

      {clue.kind === 'audio' && <AudioClue soft={explained} />}

      {explained && <span className={styles.caption}>{caption}</span>}
    </div>
  )
}

/**
 * How long each card in a batch waits on the one before it. Short of the turn
 * itself, so the cascade overlaps rather than queues.
 */
const STAGGER_MS = 90

/**
 * A music clue, as the room sees it: one picture, the same on every one of
 * them. There is nothing about a piece of music worth drawing, and the clue is
 * what the speakers are doing - so the card only has to say "listen", which is
 * why `AUDIO_CLUE_IMAGE` is a single asset rather than one per clue.
 *
 * What used to be here was a `<audio controls>`, which was a control on the one
 * board where nothing may be pressed, and a second place playback could start
 * from. The host runs it now, from the other window, through `clueSet.audio`.
 *
 * The image is optional like every other asset: without the file the card falls
 * back to a note, the way a missing hieroglyph falls back to its name.
 *
 * Which track it was is the caption, drawn by the card above rather than here,
 * because a picture clue names itself in exactly the same way at exactly the
 * same moment. This only has to go soft underneath it.
 */
function AudioClue({ soft = false }: { soft?: boolean }) {
  const [failed, setFailed] = useState(false)

  return (
    <div className={styles.audio} data-soft={soft || undefined}>
      {failed ? (
        <span className={styles.audioFallback} aria-hidden="true">
          &#9835;
        </span>
      ) : (
        <img
          className={styles.audioImage}
          src={AUDIO_CLUE_IMAGE}
          /* Not decorative: on a music clue this picture is the whole card. */
          alt={t('play.musicClue')}
          onError={() => setFailed(true)}
          draggable={false}
        />
      )}
    </div>
  )
}
