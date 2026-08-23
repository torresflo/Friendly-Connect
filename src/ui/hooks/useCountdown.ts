import { useEffect, useRef } from 'react'

/**
 * Drives the engine's clocks. The engine owns the countdown - it decrements on
 * TICK and decides what expiry means - so this hook only decides *when* a tick
 * happens, never what it does.
 *
 * Ticks are scheduled against wall-clock time rather than a fixed interval, so
 * a busy frame or a backgrounded tab cannot make the clock drift slow.
 */
export function useCountdown(running: boolean, onTick: () => void): void {
  const tick = useRef(onTick)
  tick.current = onTick

  useEffect(() => {
    if (!running) return

    let frame = 0
    let nextAt = performance.now() + 1000

    function loop(now: number) {
      // Catch up if frames were dropped, but never spiral: at most a few ticks.
      let guard = 0
      while (now >= nextAt && guard < 5) {
        tick.current()
        nextAt += 1000
        guard++
      }
      if (guard >= 5) nextAt = now + 1000
      frame = requestAnimationFrame(loop)
    }

    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [running])
}
