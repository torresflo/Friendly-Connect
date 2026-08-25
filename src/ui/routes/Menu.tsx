import { useCallback, useEffect, useState } from 'react'
import {
  createEmptyGame,
  duplicateGame,
  exportGameFile,
  importGameFile,
} from '@/storage/file'
import { deleteGame, listGames, saveGame, type LibraryEntry } from '@/storage/library'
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
    setNotice(`Imported "${result.game.title}".`)
    await refresh()
  }

  const handleDuplicate = async (entry: LibraryEntry) => {
    await saveGame(duplicateGame(entry.game))
    await refresh()
  }

  const handleDelete = async (entry: LibraryEntry) => {
    if (!confirm(`Delete "${entry.game.title}"? This cannot be undone.`)) return
    await deleteGame(entry.game.id)
    await refresh()
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className="eyebrow">Quiz Night</p>
          <h1 className={styles.title}>Friendly Connect</h1>
        </div>
        <div className="row">
          <button type="button" className="btn" onClick={handleImport}>
            Import
          </button>
          <button type="button" className="btn btn--primary" onClick={handleNew}>
            New game
          </button>
        </div>
      </header>

      {notice && (
        <div className={styles.notice} role="status">
          <pre className={styles.noticeText}>{notice}</pre>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => setNotice(null)}
            aria-label="Dismiss"
          >
            ×
          </button>
        </div>
      )}

      <div className={`${styles.list} scroll`}>
        {entries === null && <p className="muted">Loading…</p>}

        {entries?.length === 0 && (
          <div className={`panel ${styles.empty}`}>
            <h2>No games yet</h2>
            <p className="muted">
              Create one from scratch, or import a <code>.oc.json</code> file someone
              sent you.
            </p>
          </div>
        )}

        {entries?.map((entry) => (
          <article key={entry.game.id} className={`panel ${styles.card}`}>
            <div className={styles.cardMain}>
              <h2 className={styles.cardTitle}>{entry.game.title}</h2>
              <p className={styles.cardMeta}>
                {entry.problems === 0 ? (
                  <span className={styles.ready}>Ready to play</span>
                ) : (
                  <span className={styles.draft}>
                    {entry.problems} thing{entry.problems === 1 ? '' : 's'} left to fix
                  </span>
                )}
                <span className="faint"> · edited {formatDate(entry.game.updatedAt ?? entry.game.createdAt)}</span>
              </p>
            </div>

            <div className={styles.cardActions}>
              <button
                type="button"
                className="btn btn--primary"
                disabled={entry.problems > 0}
                onClick={() => onPlay(entry.game.id)}
                title={entry.problems > 0 ? 'Finish the game before playing it' : undefined}
              >
                Play
              </button>
              <button type="button" className="btn" onClick={() => onEdit(entry.game.id)}>
                Edit
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => exportGameFile(entry.game)}
              >
                Export
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => void handleDuplicate(entry)}
              >
                Duplicate
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--danger"
                onClick={() => void handleDelete(entry)}
              >
                Delete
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
  if (Number.isNaN(date.getTime())) return 'unknown'
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}
