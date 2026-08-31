import { useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { AUDIO_CLUE_IMAGE } from '@/assets/manifest'
import type { Clue } from '@/engine/schema'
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
      {clue.kind === 'text' && <ClueText text={clue.text} />}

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
          alt="Music clue"
          onError={() => setFailed(true)}
          draggable={false}
        />
      )}
    </div>
  )
}

/**
 * The clue, set as large as its card will take it.
 *
 * A card is a fixed box - --clue-card-h - and it clips rather than scrolls, so
 * a size that suits "Vesta" loses the tail of a sentence off the bottom edge
 * and loses a long word off the right. The rule is that the words are never
 * broken: a clue is one piece of text and a hyphen dropped into the middle of
 * it would read, from the back of the room, as part of the clue. So the *size*
 * gives way instead, and keeps giving until the whole thing fits.
 *
 * Fitting is measured rather than estimated. Character counts would be a
 * guess: they cannot tell "Vesta" from "Llanfairpwllgwyngyll", and a card's
 * proportions change with --clue-card-h, the column count and the window.
 * Measuring costs a handful of reflows when a clue lands, which is once a
 * clue, and is right every time instead of usually.
 */
function ClueText({ text }: { text: string }) {
  const box = useRef<HTMLSpanElement>(null)
  useFitToCard(box, text)
  return (
    <span ref={box} className={styles.text}>
      {text}
    </span>
  )
}

/**
 * Keeps the text sized to the card it is in, re-fitting when either changes.
 *
 * The observer watches the *card*, not the window: every way the box can move
 * arrives there - the window resizing, --clue-card-h stepping at a breakpoint,
 * a round going from two columns to four. --fs-clue, where the fit starts
 * from, is a share of the window, so a resize moves that too; the same
 * observation covers both because the card is a share of the window as well.
 */
function useFitToCard(box: RefObject<HTMLSpanElement | null>, text: string) {
  useLayoutEffect(() => {
    const element = box.current
    const card = element?.parentElement
    if (!element || !card) return

    const refit = () => fitToCard(element, card)
    refit()

    // jsdom has no ResizeObserver, and no layout for one to report on.
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(refit)
    observer.observe(card)
    return () => observer.disconnect()
  }, [box, text])
}

/**
 * How small the fitter is allowed to go if the card still says no, as a share
 * of --fs-clue. Read from --clue-fit-min so the knob stays in tokens.css with
 * the rest of the sizes; this is only what to do if the token is missing.
 */
const FIT_MIN = 0.4

/** Sets `text`'s font size to the largest one that fits inside `card`. */
function fitToCard(text: HTMLElement, card: HTMLElement) {
  // Back to the size the stylesheet asks for, which is both the ceiling and
  // the answer whenever the clue is short enough not to need this at all.
  text.style.removeProperty('font-size')

  const style = getComputedStyle(card)
  const width = card.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  const height = card.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
  // No layout yet, or no layout at all - leave the stylesheet's size alone.
  if (!(width > 0) || !(height > 0)) return

  const ceiling = parseFloat(getComputedStyle(text).fontSize)
  if (!(ceiling > 0)) return
  const share = parseFloat(style.getPropertyValue('--clue-fit-min'))
  const floor = ceiling * (share > 0 ? share : FIT_MIN)

  const size = fitFontSize(floor, ceiling, (px) => {
    text.style.fontSize = `${px}px`
    // offsetWidth/Height are layout, so the reveal animation's scale() does
    // not creep into the measurement the way a bounding rect would.
    return text.offsetWidth <= width && text.offsetHeight <= height
  })
  text.style.fontSize = `${size}px`
}

/** Close enough: half a pixel of font size is not visible on a projector. */
const TOLERANCE = 0.5

/**
 * The largest size between `floor` and `ceiling` that `fits` accepts.
 *
 * Text that fits at a size fits at every smaller one, so the range splits:
 * eight or so probes rather than the fifty a pixel-at-a-time walk would take,
 * and each probe costs a reflow. `small` is always a size known to fit and
 * `large` always one known not to, so whatever the search does the answer it
 * returns has been measured and not inferred.
 *
 * `floor` is returned when even that does not fit. At that point the clue is
 * too long for the board and wants shortening - shrinking it further would
 * only trade a clipped clue for an unreadable one.
 */
export function fitFontSize(
  floor: number,
  ceiling: number,
  fits: (size: number) => boolean,
): number {
  if (fits(ceiling)) return ceiling
  if (!fits(floor)) return floor

  let small = floor
  let large = ceiling
  while (large - small > TOLERANCE) {
    const middle = (small + large) / 2
    if (fits(middle)) small = middle
    else large = middle
  }
  return small
}
