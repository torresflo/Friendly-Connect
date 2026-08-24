import { useEffect, useRef, useState } from 'react'

/**
 * Holds a screen wake lock while `active`, so a team's phone does not dim
 * mid-question. A no-op wherever the API is missing.
 *
 * The awkward part is that the lock is not durable: the OS drops it whenever
 * the tab stops being visible, and never gives it back on its own. So this
 * cannot be a bare effect - it also has to listen for the tab coming back and
 * ask again.
 */
export function useWakeLock(active: boolean): { held: boolean; supported: boolean } {
  // `navigator.wakeLock` is typed as always present, so the runtime check has
  // to be an `in` test rather than a truthiness one.
  const supported =
    typeof navigator !== 'undefined' && 'wakeLock' in navigator && navigator.wakeLock != null

  const [held, setHeld] = useState(false)
  const sentinel = useRef<WakeLockSentinel | null>(null)

  useEffect(() => {
    if (!supported) return

    let cancelled = false

    const release = () => {
      const current = sentinel.current
      sentinel.current = null
      setHeld(false)
      void current?.release().catch(() => {})
    }

    const acquire = async () => {
      if (cancelled || !active) return
      if (sentinel.current) return
      if (document.visibilityState !== 'visible') return
      try {
        const next = await navigator.wakeLock.request('screen')
        // StrictMode's cleanup can run before this resolves, in which case the
        // lock we just took belongs to nobody - drop it rather than leak it.
        if (cancelled || !active) {
          void next.release().catch(() => {})
          return
        }
        sentinel.current = next
        setHeld(true)
        // Fires when the OS takes it back, so `held` never lies.
        next.addEventListener('release', () => {
          if (sentinel.current === next) {
            sentinel.current = null
            setHeld(false)
          }
        })
      } catch {
        // Safari in Low Power Mode refuses. A dimming screen is a nuisance;
        // a thrown error in a buzzer is a broken game.
      }
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible') void acquire()
    }

    if (active) void acquire()
    else release()

    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisibility)
      release()
    }
  }, [active, supported])

  return { held, supported }
}
