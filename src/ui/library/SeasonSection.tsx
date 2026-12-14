import { useState, type ReactNode } from 'react'
import { t } from '@/i18n'
import type { Episode, SeasonGroup } from '@/storage/organize'
import { useReorder } from '../edit/useReorder'
import styles from './library.module.css'

type ReorderProps = Pick<ReturnType<typeof useReorder>, 'itemProps' | 'handle'>

/**
 * One season: a header that folds it away, then its episodes in order.
 * Episodes are dragged into a new order only when nothing is filtered out,
 * since a drop between two visible episodes says nothing about hidden ones.
 */
export function SeasonSection({
  group,
  open,
  filtering,
  renaming,
  onToggle,
  onStartRename,
  onRename,
  onNewEpisode,
  onExport,
  onDelete,
  onReorder,
  renderEpisode,
}: {
  group: SeasonGroup
  open: boolean
  filtering: boolean
  renaming: boolean
  onToggle: () => void
  onStartRename: () => void
  /** Null when renaming was cancelled. */
  onRename: (title: string | null) => void
  onNewEpisode: () => void
  onExport: () => void
  onDelete: () => void
  onReorder: (from: number, to: number) => void
  renderEpisode: (episode: Episode, reorder: ReorderProps | null) => ReactNode
}) {
  const { season, total, ready } = group
  const reorder = useReorder(`season-${season.id}`, onReorder)
  const drafts = total - ready

  return (
    <section className={styles.section} aria-label={season.title}>
      <header className={styles.sectionHeader}>
        {renaming ? (
          <RenameField title={season.title} onDone={onRename} />
        ) : (
          <button
            type="button"
            className={styles.toggle}
            aria-expanded={open}
            disabled={filtering}
            onClick={onToggle}
          >
            <span className={styles.chevron} aria-hidden>
              ▸
            </span>
            <h2 className={styles.sectionTitle}>{season.title}</h2>
          </button>
        )}
        <span className={`faint ${styles.sectionMeta}`}>
          {t('season.episodes', { count: total })}
          {ready > 0 && (
            <>
              {' · '}
              <span className={styles.ready}>{t('season.ready', { count: ready })}</span>
            </>
          )}
          {drafts > 0 && (
            <>
              {' · '}
              <span className={styles.draft}>{t('season.drafts', { count: drafts })}</span>
            </>
          )}
        </span>
        <div className={styles.sectionActions}>
          <button type="button" className="btn btn--sm" onClick={onNewEpisode}>
            {t('season.newEpisode')}
          </button>
          <button type="button" className="btn btn--sm btn--ghost" onClick={onStartRename}>
            {t('season.rename')}
          </button>
          <button
            type="button"
            className="btn btn--sm btn--ghost"
            onClick={onExport}
            disabled={total === 0 || drafts > 0}
            title={drafts > 0 ? t('season.cantExport') : undefined}
          >
            {t('season.export')}
          </button>
          <button type="button" className="btn btn--sm btn--ghost btn--danger" onClick={onDelete}>
            {t('season.delete')}
          </button>
        </div>
      </header>

      {open && (
        <div className={`${styles.episodes} ${styles.filed}`}>
          {total === 0 && <p className={`muted ${styles.emptySeason}`}>{t('season.empty')}</p>}
          {group.episodes.map((episode) =>
            renderEpisode(episode, filtering || total < 2 ? null : reorder),
          )}
        </div>
      )}
    </section>
  )
}

/** The season title, as a field: Enter or leaving it keeps the change, Escape drops it. */
function RenameField({
  title,
  onDone,
}: {
  title: string
  onDone: (title: string | null) => void
}) {
  const [value, setValue] = useState(title)
  const [done, setDone] = useState(false)

  const finish = (result: string | null) => {
    if (done) return
    setDone(true)
    const trimmed = result?.trim()
    onDone(trimmed ? trimmed : null)
  }

  return (
    <input
      className={`input ${styles.rename}`}
      aria-label={t('season.title')}
      value={value}
      autoFocus
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => finish(value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') finish(value)
        if (event.key === 'Escape') finish(null)
      }}
    />
  )
}
