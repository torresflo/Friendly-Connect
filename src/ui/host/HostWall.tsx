import { useMemo } from 'react'
import { WALL_GLYPHS } from '@/engine/glyphs'
import { t } from '@/i18n'
import { glyphName } from '@/i18n/names'
import { livesLeft, looseTiles, unresolvedRows, wallFor } from '@/engine/machine/wall'
import { WALL_LIVES } from '@/engine/scoring'
import type { WallGroup } from '@/engine/schema'
import { GlyphButton } from '../components/Glyph'
import { HostNotes } from './HostNotes'
import type { HostRoundProps } from './HostRoundProps'
import styles from './host.module.css'

/**
 * Round 3, as the host works it.
 *
 * Two halves: the four connections, each with its clues and its host notes,
 * open from the start; and a compact grid the host can actually press, because
 * the wall is played from here and from the team's phone. Every tile carries
 * its connection - this screen has no secrets to keep from the person reading
 * it, and it is what makes a wall workable when the phones are not out.
 *
 * The grid is derived with the same engine helpers the projected board uses, so
 * the two cannot drift into showing different tiles.
 */
export function HostWall({ state, dispatch, onHover }: HostRoundProps) {
  const wall = state.wall
  const wallData = wall ? wallFor(wall, state.game) : null

  const groupsById = useMemo(() => {
    const map = new Map<string, { group: WallGroup; index: number }>()
    wallData?.groups.forEach((group, index) => map.set(group.id, { group, index }))
    return map
  }, [wallData])

  if (!wall) return null

  if (wall.stage === 'picking') {
    return (
      <div className={styles.panel}>
        <p className="eyebrow">{t('host.wall.picks', { team: state.teams[wall.team].name })}</p>
        <div className={styles.pickList}>
          {WALL_GLYPHS.map((glyph, index) => (
            <div
              key={glyph}
              className={styles.pickRow}
              data-taken={wall.taken.includes(glyph) || undefined}
            >
              <span className={styles.pickKey}>{index + 1}</span>
              <div className={styles.pickGlyph}>
                <GlyphButton
                  id={glyph}
                  taken={wall.taken.includes(glyph)}
                  disabled={false}
                  onPick={() => dispatch({ type: 'PICK_WALL', glyph })}
                  onHover={onHover}
                />
              </div>
              <div className={styles.pickText}>
                <span className={styles.pickName}>{glyphName(glyph)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (!wallData) return null

  const lives = livesLeft(wall)
  const shown = wall.solutionShown ? unresolvedRows(wall) : []
  const loose = wall.solutionShown ? [] : looseTiles(wall)
  const namingGroupId = wall.stage === 'naming' ? wall.namingOrder[wall.namingIndex] : undefined

  return (
    <div className={styles.wallPanel}>
      <div className={styles.wallGridSide}>
        <div className={styles.wallStatus}>
          <span className="eyebrow">{t('host.wall.teamWall', { team: state.teams[wall.team].name })}</span>
          <div className="spacer" />
          {lives !== null && (wall.stage === 'solving' || wall.stage === 'failed') && (
            <span className={styles.lives} aria-label={t('host.wall.lives', { count: lives })}>
              {Array.from({ length: WALL_LIVES }, (_, i) => (
                <span key={i} className={styles.life} data-spent={i >= lives || undefined} />
              ))}
            </span>
          )}
        </div>

        <div className={styles.wallGrid}>
          {[...wall.solved, ...shown].map((solved, row) =>
            solved.tileIds.map((tileId) => {
              const tile = wall.tiles.find((candidate) => candidate.id === tileId)
              return (
                <div key={tileId} className={styles.wallTile} data-solved={row + 1}>
                  {tile?.text}
                </div>
              )
            }),
          )}

          {loose.map((tile) => (
            <button
              key={tile.id}
              type="button"
              className={styles.wallTile}
              data-group={(groupsById.get(tile.groupId)?.index ?? 0) + 1}
              data-selected={wall.selected.includes(tile.id) || undefined}
              disabled={wall.stage !== 'solving' || wall.frozen || state.paused}
              /* No `team` on the action: the engine reads that as the host,
                 who is always allowed. Only a phone has to name itself. */
              onClick={() => dispatch({ type: 'SELECT_TILE', tileId: tile.id })}
            >
              {tile.text}
            </button>
          ))}
        </div>

        {wall.stage === 'naming' && (
          <p className={styles.stageLine}>
            {t('host.wall.connectionOf', {
              n: wall.namingIndex + 1,
              total: wall.namingOrder.length,
            })}
            {wall.namingIndex >= wall.solved.length && ` · ${t('host.wall.notResolved')}`}
          </p>
        )}

        {wall.stage === 'done' && (
          <p className={styles.stageLine}>
            {t('host.wall.awarded', { count: wall.awarded ?? 0, team: state.teams[wall.team].name })}
            {wall.awarded === 10 && ` · ${t('host.wall.perfect')}`}
          </p>
        )}
      </div>

      <ol className={styles.connectionList}>
        {wallData.groups.map((group, index) => {
          const resolved = wall.solved.some((solved) => solved.groupId === group.id)
          return (
            <li
              key={group.id}
              className={styles.connectionRow}
              data-group={index + 1}
              data-resolved={resolved || undefined}
              data-naming={group.id === namingGroupId || undefined}
            >
              <p className={styles.connectionName}>{group.connection}</p>
              <p className={styles.connectionClues}>{group.clues.join(' · ')}</p>
              <HostNotes notes={group.notes} />
            </li>
          )
        })}
      </ol>
    </div>
  )
}
