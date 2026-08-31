import { useCallback, useLayoutEffect, useRef } from 'react'

/**
 * Animates elements from wherever they were to wherever the render has just
 * put them.
 *
 * The wall is a grid that reflows: resolving a group locks four tiles into a
 * row at the top and every loose tile below shuffles up to close the gap. Laid
 * out by the browser, that happens between two frames - the four tiles the
 * team just found are simply somewhere else, and so is everything else, which
 * is the one moment in the round where the board could say *these four* and
 * instead says nothing. So each element is measured before the render and
 * after it, put back where it was, and let go: the browser draws the travel.
 *
 * Elements are addressed by a caller's key rather than by identity, because
 * the thing that moves is not the thing that stays. A tile crossing from the
 * loose tiles to a resolved row is drawn by a different branch of the wall's
 * JSX, so React unmounts one node and mounts another - the tile the room is
 * watching, with a new DOM element under it. Keying by tile id is what lets a
 * measurement outlive the element it was taken from.
 *
 * The travel is a script animation of `translate` and not of `transform`:
 * `transform` is where the tiles keep their selected scale and their shake,
 * and a flight that overwrote either would make the wall fight itself. They
 * are separate properties, so they simply compose.
 */
export function useFlip() {
  const nodes = useRef(new Map<string, HTMLElement>())
  const rects = useRef(new Map<string, { left: number; top: number }>())
  const flying = useRef(new Map<string, Animation>())
  const refs = useRef(new Map<string, (node: HTMLElement | null) => void>())

  /**
   * The ref to hang on the element drawing `key`. Memoised per key: a fresh
   * function every render would have React detach and re-attach every tile on
   * every tick of the clock.
   */
  const ref = useCallback((key: string) => {
    const existing = refs.current.get(key)
    if (existing) return existing
    const attach = (node: HTMLElement | null) => {
      if (node) nodes.current.set(key, node)
      // Only the element is forgotten. Its last position lives in `rects`
      // until the next measurement, which is the render that has to know
      // where the element replacing it should start from.
      else nodes.current.delete(key)
    }
    refs.current.set(key, attach)
    return attach
  }, [])

  useLayoutEffect(() => {
    /*
     * Any flight still in the air is ours, and a rect read through one is the
     * position the element is passing over rather than the one it is going to.
     * Cancelling first is what makes a second move mid-flight measure from the
     * truth. It cannot disturb the stylesheet's own transitions: a cancelled
     * script animation changes no computed value, so nothing transitions back.
     */
    flying.current.forEach((animation) => animation.cancel())
    flying.current.clear()

    /*
     * Only what is on the board now. A key that has left it - the second
     * team's wall replacing the first - drops its position rather than lying
     * in wait to fly a same-named tile in from a board that is gone.
     *
     * That does not cost the unmount its memory, which is the whole point of
     * keying by name: React deletes the old node and attaches the new one in
     * the same commit, and host refs attach before their parent's layout
     * effect, so a tile crossing into a resolved row is mounted by the time
     * this runs and was mounted the last time it ran.
     */
    const previous = rects.current
    const current = new Map<string, { left: number; top: number }>()
    nodes.current.forEach((node, key) => {
      const box = node.getBoundingClientRect()
      current.set(key, { left: box.left, top: box.top })
    })
    rects.current = current

    if (!canAnimate()) return

    let duration = 0
    nodes.current.forEach((node, key) => {
      const from = previous.get(key)
      const to = current.get(key)
      if (!from || !to) return
      const dx = from.left - to.left
      const dy = from.top - to.top
      // Sub-pixel drift is the window resizing, not a tile moving.
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return

      duration = duration || travelMs(node)
      const animation = node.animate(
        [{ translate: `${dx}px ${dy}px` }, { translate: 'none' }],
        { duration, easing: 'cubic-bezier(0.22, 0.68, 0.28, 1)' },
      )
      animation.onfinish = () => {
        if (flying.current.get(key) === animation) flying.current.delete(key)
      }
      flying.current.set(key, animation)
    })
  })

  return ref
}

/**
 * How long a tile takes to cross the board, read off `--t-slow` so the knob
 * stays in tokens.css with the rest of the motion - a script animation is
 * outside the stylesheet, not outside the theme.
 */
const FALLBACK_MS = 420

function travelMs(node: HTMLElement): number {
  const declared = parseFloat(getComputedStyle(node).getPropertyValue('--t-slow'))
  return declared > 0 ? declared : FALLBACK_MS
}

/**
 * jsdom has no layout to measure and no `animate` to drive; a room that has
 * asked for less motion has both and wants neither.
 */
function canAnimate(): boolean {
  if (typeof Element === 'undefined' || typeof Element.prototype.animate !== 'function') {
    return false
  }
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}
