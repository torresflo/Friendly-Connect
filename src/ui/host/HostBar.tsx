import { t } from '@/i18n'
import styles from './HostBar.module.css'

/**
 * The host's controls, described rather than drawn, so the layout, the key
 * hints and the hotkey bindings all come from one place. The descriptions
 * themselves are in `controls/`, a table per round.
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

const TONE_CLASS: Record<NonNullable<HostControl['tone']>, string> = {
  primary: 'btn--primary',
  good: 'btn--good',
  danger: 'btn--danger',
  plain: '',
}

function keyHint(hotkey: string): string {
  return hotkey === ' ' ? t('key.space') : hotkey.toUpperCase()
}

export function HostBar({
  controls,
  isFullscreen,
  muted,
  pause,
  onToggleFullscreen,
  onToggleMute,
  onExit,
}: {
  controls: HostControl[]
  isFullscreen: boolean
  muted: boolean
  /** The emergency stop. Null where there is no clock to stop. */
  pause: { paused: boolean; disabled: boolean; onToggle: () => void } | null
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
        {pause && (
          <button
            type="button"
            className={`btn ${pause.paused ? 'btn--primary' : 'btn--ghost'}`}
            disabled={pause.disabled}
            onClick={pause.onToggle}
          >
            <span className="key">T</span>
            {pause.paused ? t('bar.resume') : t('bar.pause')}
          </button>
        )}
        <button type="button" className="btn btn--ghost" onClick={onToggleMute}>
          <span className="key">M</span>
          {muted ? t('bar.unmute') : t('bar.mute')}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onToggleFullscreen}>
          <span className="key">F</span>
          {isFullscreen ? t('bar.exitFullscreen') : t('bar.fullscreen')}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onExit}>
          <span className="key">Esc</span>
          {t('bar.quit')}
        </button>
      </div>
    </footer>
  )
}
