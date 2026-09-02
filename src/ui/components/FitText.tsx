import { useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'

/**
 * A line of text set as large as the box around it will take it.
 *
 * The board is made of fixed boxes that clip - a clue card is --clue-card-h
 * tall, a wall tile is --wall-tile-h - so a size that suits "Vesta" loses the
 * tail of a sentence off the bottom edge and loses a long word off the right.
 * The rule is that the words are never broken: a clue is one piece of text and
 * a hyphen dropped into the middle of it would read, from the back of the
 * room, as part of the clue. So the *size* gives way instead, and keeps giving
 * until the whole thing fits.
 *
 * A clue written over several lines is the same problem with more of it. The
 * newlines are the writer's, so they are kept - the stylesheet sets
 * `white-space: pre-line` wherever a clue is drawn - and the fit simply has a
 * taller piece of text to find room for.
 *
 * Fitting is measured rather than estimated. Character counts would be a
 * guess: they cannot tell "Vesta" from "Llanfairpwllgwyngyll", nor a clue of
 * one line from the same words over three, and a box's proportions change with
 * its height token, the column count and the window. Measuring costs a handful
 * of reflows when the text lands, which is once a clue, and is right every
 * time instead of usually.
 *
 * The element it fits itself to is its parent, so whatever draws it decides
 * the box: `ClueCard` hands it the card, the wall hands it the part of a tile
 * left over once a revealed connection has taken its line.
 */
export function FitText({ text, className }: { text: string; className?: string }) {
  const box = useRef<HTMLSpanElement>(null)
  useFitToBox(box, text)
  return (
    <span ref={box} className={className}>
      {text}
    </span>
  )
}

/**
 * Keeps the text sized to the box it is in, re-fitting when either changes.
 *
 * The observer watches the *box*, not the window: every way it can move
 * arrives there - the window resizing, a height token stepping at a
 * breakpoint, a round going from two columns to four. The font size the fit
 * starts from is a share of the window, so a resize moves that too; the same
 * observation covers both because the box is a share of the window as well.
 */
function useFitToBox(box: RefObject<HTMLSpanElement | null>, text: string) {
  useLayoutEffect(() => {
    const element = box.current
    const parent = element?.parentElement
    if (!element || !parent) return

    const refit = () => fitToBox(element, parent)
    refit()

    // jsdom has no ResizeObserver, and no layout for one to report on.
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(refit)
    observer.observe(parent)
    return () => observer.disconnect()
  }, [box, text])
}

/**
 * How small the fitter is allowed to go if the box still says no, as a share
 * of the size the stylesheet asked for. Read from --clue-fit-min so the knob
 * stays in tokens.css with the rest of the sizes; this is only what to do if
 * the token is missing.
 */
const FIT_MIN = 0.4

/** Sets `text`'s font size to the largest one that fits inside `box`. */
function fitToBox(text: HTMLElement, box: HTMLElement) {
  // Back to the size the stylesheet asks for, which is both the ceiling and
  // the answer whenever the text is short enough not to need this at all.
  text.style.removeProperty('font-size')

  const style = getComputedStyle(box)
  const width = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  const height = box.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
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
