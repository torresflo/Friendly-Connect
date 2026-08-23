import { useEffect } from 'react'
import styles from './HostBar.module.css'

/**
 * The host's controls. Rounds declare what they need rather than each drawing
 * its own bar, so the layout, the key hints and the hotkey bindings all come
 * from one description.
 */
export type HostControl = {
  id: string
  label: string
  /** Lowercase key, matched by useHotkeys. ' ' is Space. */
  hotkey?: string
  onPress: () => void
  disabled?: boolean
  tone?: 'primary' | 'good' | 'danger' | 'plain'
}

/**
 * Publishes a round's controls to the bar. Pass a memoised array - this runs
 * whenever its identity changes.
 */
export function useHostControls(
  setControls: (controls: HostControl[]) => void,
  controls: HostControl[],
): void {
  useEffect(() => {
    setControls(controls)
    return () => setControls([])
  }, [controls, setControls])
}

const TONE_CLASS: Record<NonNullable<HostControl['tone']>, string> = {
  primary: 'btn--primary',
  good: 'btn--good',
  danger: 'btn--danger',
  plain: '',
}

function keyHint(hotkey: string): string {
  return hotkey === ' ' ? 'Space' : hotkey.toUpperCase()
}

export function HostBar({
  controls,
  isFullscreen,
  muted,
  onToggleFullscreen,
  onToggleMute,
  onExit,
}: {
  controls: HostControl[]
  isFullscreen: boolean
  muted: boolean
  onToggleFullscreen: () => void
  onToggleMute: () => void
  onExit: () => void
}) {
  return (
    <footer className={styles.bar}>
      <div className={styles.controls}>
        {controls.map((control) => (
          <button
            key={control.id}
            type="button"
            className={`btn ${TONE_CLASS[control.tone ?? 'plain']}`}
            disabled={control.disabled}
            onClick={control.onPress}
          >
            {control.hotkey && <span className="key">{keyHint(control.hotkey)}</span>}
            {control.label}
          </button>
        ))}
      </div>

      <div className="spacer" />

      <div className={styles.system}>
        <button type="button" className="btn btn--ghost" onClick={onToggleMute}>
          <span className="key">M</span>
          {muted ? 'Unmute' : 'Mute'}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onToggleFullscreen}>
          <span className="key">F</span>
          {isFullscreen ? 'Exit full screen' : 'Full screen'}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onExit}>
          <span className="key">Esc</span>
          Quit
        </button>
      </div>
    </footer>
  )
}
