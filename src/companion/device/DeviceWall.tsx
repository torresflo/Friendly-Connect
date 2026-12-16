import { useEffect, useRef, useState } from 'react'
import { WALL_LIVES } from '@/engine/scoring'
import { t } from '@/i18n'
import type { DeviceView, DeviceWallView } from '../view'
import { Clock } from './Clock'
import { ScoreLine } from './ScoreLine'
import styles from './DeviceWall.module.css'

/**
 * The wall, in the team's hands.
 *
 * Selection is host-authoritative: a tap is sent and the tile lights up when
 * the next snapshot says so. The round trip is a few milliseconds on a LAN,
 * and it buys correctness at the one moment that matters - the fourth tile
 * resolves a group inside the reducer, so a device guessing locally would show
 * four selected tiles that the host had already cleared.
 *
 * The tapped tile still gets a "pending" tint immediately, so the tap feels
 * answered without pretending to know the outcome.
 */
export function DeviceWall({
  view,
  wall,
  onTile,
  onClear,
}: {
  view: DeviceView
  wall: DeviceWallView
  onTile: (tileId: string) => number
  onClear: () => number
}) {
  const [pending, setPending] = useState<string | null>(null)
  const [shaking, setShaking] = useState(false)
  const lastShake = useRef(wall.shakeToken)

  // A snapshot has landed, so whatever we were waiting on is settled.
  useEffect(() => {
    setPending(null)
  }, [wall.selected, wall.solvedCount])

  useEffect(() => {
    if (wall.shakeToken === lastShake.current) return
    lastShake.current = wall.shakeToken
    setShaking(true)
    navigator.vibrate?.(120)
    const timer = setTimeout(() => setShaking(false), 450)
    return () => clearTimeout(timer)
  }, [wall.shakeToken])

  const locked = wall.tiles.filter((tile) => tile.row !== null)
  const loose = wall.tiles.filter((tile) => tile.row === null)
  const interactive = wall.yours && wall.stage === 'solving' && !wall.frozen && !wall.paused

  return (
    <div className={styles.screen}>
      <ScoreLine view={view} />
      <Clock
        secondsLeft={wall.secondsLeft}
        total={wall.totalSeconds}
        running={wall.running}
        note={wall.paused ? t('device.reject.paused') : undefined}
      />

      {wall.lives !== null && (
        <div className={styles.lives} aria-label={t('host.wall.lives', { count: wall.lives })}>
          {Array.from({ length: WALL_LIVES }, (_, index) => (
            <span key={index} className={styles.life} data-spent={index >= wall.lives!} />
          ))}
        </div>
      )}

      <div className={styles.grid} data-shaking={shaking || undefined}>
        {locked.map((tile) => (
          <div key={tile.id} className={styles.tile} data-row={tile.row}>
            {tile.text}
          </div>
        ))}
        {loose.map((tile) => (
          <button
            key={tile.id}
            type="button"
            className={styles.tile}
            data-selected={wall.selected.includes(tile.id) || undefined}
            data-pending={pending === tile.id || undefined}
            disabled={!interactive}
            onPointerDown={() => {
              if (!interactive) return
              setPending(tile.id)
              onTile(tile.id)
            }}
          >
            {tile.text}
          </button>
        ))}
      </div>

      <button
        type="button"
        className={`btn ${styles.clear}`}
        disabled={!interactive || wall.selected.length === 0}
        onClick={() => onClear()}
      >
        {t('control.clearSelection')}
      </button>
    </div>
  )
}
