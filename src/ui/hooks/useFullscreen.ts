import { useCallback, useEffect, useState } from 'react'

/** Toggles fullscreen on the document, for projecting the board. */
export function useFullscreen(): {
  isFullscreen: boolean
  toggle: () => void
  /** Go full screen and stay there - for a gesture that means "start", not "toggle". */
  request: () => void
} {
  const [isFullscreen, setIsFullscreen] = useState(
    () => typeof document !== 'undefined' && document.fullscreenElement !== null,
  )

  useEffect(() => {
    const onChange = () => setIsFullscreen(document.fullscreenElement !== null)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  /*
   * Both go through here because the Fullscreen API is not everywhere - an
   * iframe without the permission, and jsdom, have no `requestFullscreen` at
   * all. Missing means "no full screen available", never a thrown TypeError.
   */
  const enter = useCallback(() => {
    void document.documentElement.requestFullscreen?.().catch(() => {})
  }, [])

  const toggle = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {})
    } else {
      enter()
    }
  }, [enter])

  const request = useCallback(() => {
    if (document.fullscreenElement) return
    enter()
  }, [enter])

  return { isFullscreen, toggle, request }
}
