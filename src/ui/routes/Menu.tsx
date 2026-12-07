import { useCallback, useEffect, useState } from 'react'
import {
  createEmptyGame,
  duplicateGame,
  exportGameFile,
  importGameFile,
} from '@/storage/file'
import { locale, t } from '@/i18n'
import { LanguageSelect } from '../components/LanguageSelect'
import { deleteGame, listGames, saveGame, type LibraryEntry } from '@/storage/library'
import { desktop } from '@/desktop'
import { APP_VERSION } from '@/version'
import { useUpdateReady } from '../hooks/useUpdateReady'
import styles from './Menu.module.css'

/** The library: everything authored so far, with a way in to play or edit. */
export function Menu({
  onEdit,
  onPlay,
}: {
  onEdit: (id: string) => void
  onPlay: (id: string) => void
}) {
  const [entries, setEntries] = useState<LibraryEntry[] | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  // Offered here and nowhere else, so an update never interrupts a match.
  const update = useUpdateReady()

  const refresh = useCallback(async () => {
    setEntries(await listGames())
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const handleNew = async () => {
    const game = await saveGame(createEmptyGame())
    onEdit(game.id)
  }

  const handleImport = async () => {
    const result = await importGameFile()
    if (!result) return
    if (!result.ok) {
      setNotice(result.error)
      return
    }
    await saveGame(result.game)
    setNotice(t('library.imported', { title: result.game.title }))
    await refresh()
  }

  const handleDuplicate = async (entry: LibraryEntry) => {
    await saveGame(duplicateGame(entry.game))
    await refresh()
  }

  const handleDelete = async (entry: LibraryEntry) => {
    if (!confirm(t('library.confirmDelete', { title: entry.game.title }))) return
    await deleteGame(entry.game.id)
    await refresh()
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className="eyebrow">{t('library.eyebrow')}</p>
          <h1 className={styles.title}>Friendly Connect</h1>
          <p className={`faint ${styles.version}`}>
            {t('library.version', { version: APP_VERSION })}
          </p>
        </div>
        <div className="row">
          <LanguageSelect />
          <button type="button" className="btn" onClick={handleImport}>
            {t('library.import')}
          </button>
          <button type="button" className="btn btn--primary" onClick={handleNew}>
            {t('library.new')}
          </button>
        </div>
      </header>

      {update && (
        <div className={styles.update} role="status">
          <p className={styles.updateText}>{t('library.update.ready', { version: update })}</p>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => void desktop()?.installUpdate()}
          >
            {t('library.update.install')}
          </button>
        </div>
      )}

      {notice && (
        <div className={styles.notice} role="status">
          <pre className={styles.noticeText}>{notice}</pre>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => setNotice(null)}
            aria-label={t('library.dismiss')}
          >
            ×
          </button>
        </div>
      )}

      <div className={`${styles.list} scroll`}>
        {entries === null && <p className="muted">{t('library.loading')}</p>}

        {entries?.length === 0 && (
          <div className={`panel ${styles.empty}`}>
            <h2>{t('library.empty.title')}</h2>
            <p className="muted">
              {t('library.empty.body')}
            </p>
          </div>
        )}

        {entries?.map((entry) => (
          <article key={entry.game.id} className={`panel ${styles.card}`}>
            <div className={styles.cardMain}>
              <h2 className={styles.cardTitle}>{entry.game.title}</h2>
              <p className={styles.cardMeta}>
                {entry.problems === 0 ? (
                  <span className={styles.ready}>{t('editor.valid.ready')}</span>
                ) : (
                  <span className={styles.draft}>
                    {t('library.problems', { count: entry.problems })}
                  </span>
                )}
                <span className="faint">
                  {' · '}
                  {t('library.edited', {
                    date: formatDate(entry.game.updatedAt ?? entry.game.createdAt),
                  })}
                </span>
              </p>
            </div>

            <div className={styles.cardActions}>
              <button
                type="button"
                className="btn btn--primary"
                disabled={entry.problems > 0}
                onClick={() => onPlay(entry.game.id)}
                title={entry.problems > 0 ? t('library.finishFirst') : undefined}
              >
                {t('library.play')}
              </button>
              <button type="button" className="btn" onClick={() => onEdit(entry.game.id)}>
                {t('library.edit')}
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => exportGameFile(entry.game)}
              >
                {t('library.export')}
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => void handleDuplicate(entry)}
              >
                {t('library.duplicate')}
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--danger"
                onClick={() => void handleDelete(entry)}
              >
                {t('library.delete')}
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}

function formatDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return t('library.unknownDate')
  return date.toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })
}
