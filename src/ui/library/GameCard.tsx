import type { HTMLAttributes, ReactNode } from 'react'
import { locale, t } from '@/i18n'
import type { LibraryEntry } from '@/storage/library'
import type { Season } from '@/storage/seasons'
import styles from './library.module.css'

export type GameCardActions = {
  onPlay: (entry: LibraryEntry) => void
  onEdit: (entry: LibraryEntry) => void
  onExport: (entry: LibraryEntry) => void
  onDuplicate: (entry: LibraryEntry) => void
  onDelete: (entry: LibraryEntry) => void
  /** Files the game in a season, or in none with null. */
  onFile: (entry: LibraryEntry, seasonId: string | null) => void
}

/** One game in the library, in a season or not. */
export function GameCard({
  entry,
  episode,
  seasons,
  seasonId,
  actions,
  grip,
  itemProps,
}: {
  entry: LibraryEntry
  /** Its episode number, when it is in a season. */
  episode?: number
  seasons: Season[]
  seasonId: string | null
  actions: GameCardActions
  /** The drag handle, when the episode can be reordered. */
  grip?: ReactNode
  itemProps?: HTMLAttributes<HTMLElement>
}) {
  const { game } = entry
  const ready = entry.problems === 0

  return (
    <article
      {...itemProps}
      data-reorder-item
      className={`panel ${styles.card} ${itemProps?.className ?? ''}`}
    >
      <div className={styles.cardMain}>
        {grip}
        <div>
          <h3 className={styles.cardTitle}>
            {episode !== undefined && (
              <span className={styles.episodeNumber}>
                {t('season.episode', { number: episode })}
              </span>
            )}
            {episode !== undefined && ' '}
            {game.title}
          </h3>
          <p className={styles.cardMeta}>
            {ready ? (
              <span className={styles.ready}>{t('editor.valid.ready')}</span>
            ) : (
              <span className={styles.draft}>
                {t('library.problems', { count: entry.problems })}
              </span>
            )}
            <span className="faint">
              {' · '}
              {t('library.edited', { date: formatDate(game.updatedAt ?? game.createdAt) })}
            </span>
            {game.author && <span className="faint"> · {game.author}</span>}
          </p>
        </div>
      </div>

      <div className={styles.cardActions}>
        <button
          type="button"
          className="btn btn--primary"
          disabled={!ready}
          onClick={() => actions.onPlay(entry)}
          title={ready ? undefined : t('library.finishFirst')}
        >
          {t('library.play')}
        </button>
        <button type="button" className="btn" onClick={() => actions.onEdit(entry)}>
          {t('library.edit')}
        </button>
        <button type="button" className="btn btn--ghost" onClick={() => actions.onExport(entry)}>
          {t('library.export')}
        </button>
        <button
          type="button"
          className="btn btn--ghost"
          onClick={() => actions.onDuplicate(entry)}
        >
          {t('library.duplicate')}
        </button>
        <button
          type="button"
          className="btn btn--ghost btn--danger"
          onClick={() => actions.onDelete(entry)}
        >
          {t('library.delete')}
        </button>
        {seasons.length > 0 && (
          <label className={styles.fileIn}>
            <span className="faint">{t('library.season')}</span>
            <select
              className="input"
              value={seasonId ?? ''}
              onChange={(event) => actions.onFile(entry, event.target.value || null)}
            >
              <option value="">{t('library.unsorted')}</option>
              {seasons.map((season) => (
                <option key={season.id} value={season.id}>
                  {season.title}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </article>
  )
}

function formatDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return t('library.unknownDate')
  return date.toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })
}
