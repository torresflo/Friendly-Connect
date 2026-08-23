import { useEffect, useRef } from 'react'

export type HotkeyMap = Record<string, (() => void) | undefined>

/**
 * Binds single-key shortcuts on the window. Keys are matched case-insensitively
 * against `event.key`, so ' ' is Space and 'Escape' is Escape.
 *
 * Typing in a field never triggers a shortcut - that would make the editor
 * unusable - and neither does a modifier combination, so browser shortcuts
 * still work.
 */
export function useHotkeys(map: HotkeyMap, enabled = true): void {
  const ref = useRef(map)
  ref.current = map

  useEffect(() => {
    if (!enabled) return

    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return

      const target = event.target as HTMLElement | null
      if (target) {
        const tag = target.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
          return
        }
      }

      const handler = ref.current[event.key.toLowerCase()] ?? ref.current[event.key]
      if (handler) {
        event.preventDefault()
        handler()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [enabled])
}
