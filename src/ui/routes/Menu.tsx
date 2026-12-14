import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  createEmptyGame,
  duplicateGame,
  exportGameFile,
  exportSeasonFile,
  importLibraryFile,
} from '@/storage/file'
import { locale, t } from '@/i18n'
import { LanguageSelect } from '../components/LanguageSelect'
import { deleteGame, listGames, saveGame, type LibraryEntry } from '@/storage/library'
import {
  deleteSeason,
  fileGame,
  listSeasons,
  newSeason,
  replaceSeason,
  saveSeason,
  type Season,
} from '@/storage/seasons'
import {
  LIBRARY_SORTS,
  NO_FILTER,
  languagesIn,
  organizeLibrary,
  type LibraryFilter,
  type LibrarySort,
  type SeasonGroup,
} from '@/storage/organize'
import { desktop } from '@/desktop'
import { APP_VERSION } from '@/version'
import { useUpdateReady } from '../hooks/useUpdateReady'
import { moveItem } from '../edit/useReorder'
import { GameCard, type GameCardActions } from '../library/GameCard'
import { LibraryToolbar } from '../library/LibraryToolbar'
import { SeasonSection } from '../library/SeasonSection'
import styles from './Menu.module.css'
import library from '../library/library.module.css'

/** Per-browser library preferences, like the interface language. */
const SORT_KEY = 'oc-library-sort'
const FOLDED_KEY = 'oc-library-folded'
const UNSORTED = 'unsorted'

/**
 * The library: everything authored so far, with a way in to play or edit.
 * Games are grouped into seasons (see storage/seasons.ts); whatever is in no
 * season is listed after them, and is all there is until a season exists.
 */
export function Menu({
  onEdit,
  onPlay,
}: {
  onEdit: (id: string) => void
  onPlay: (id: string) => void
}) {
  const [entries, setEntries] = useState<LibraryEntry[] | null>(null)
  const [seasons, setSeasons] = useState<Season[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const [filter, setFilter] = useState<LibraryFilter>(NO_FILTER)
  const [sort, setSortState] = useState<LibrarySort>(readSort)
  const [folded, setFolded] = useState<Set<string>>(readFolded)
  const [renaming, setRenaming] = useState<string | null>(null)
  // Offered here and nowhere else, so an update never interrupts a match.
  const update = useUpdateReady()

  const refresh = useCallback(async () => {
    const [games, stored] = await Promise.all([listGames(), listSeasons()])
    setEntries(games)
    setSeasons(stored)
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const organized = useMemo(
    () => organizeLibrary(entries ?? [], seasons, sort, filter, locale()),
    [entries, seasons, sort, filter],
  )
  const languages = useMemo(() => languagesIn(entries ?? []), [entries])

  const setSort = (next: LibrarySort) => {
    setSortState(next)
    writePref(SORT_KEY, next)
  }

  const toggleFolded = (id: string) => {
    setFolded((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      writePref(FOLDED_KEY, JSON.stringify([...next]))
      return next
    })
  }

  const unfold = (id: string) => {
    if (folded.has(id)) toggleFolded(id)
  }

  /* --------------------------------------------------------------- games */

  // Seasons are listed oldest first, so this agrees with organizeLibrary on a
  // game two seasons both claim.
  const seasonOf = (gameId: string) =>
    seasons.find((season) => season.gameIds.includes(gameId))?.id ?? null

  const handleNew = async () => {
    const game = await saveGame(createEmptyGame())
    onEdit(game.id)
  }

  const handleImport = async () => {
    const result = await importLibraryFile()
    if (!result) return
    if (!result.ok) {
      setNotice(result.error)
      return
    }
    if (result.kind === 'game') {
      await saveGame(result.game)
      setNotice(t('library.imported', { title: result.game.title }))
    } else {
      for (const game of result.games) await saveGame(game)
      await replaceSeason(result.season)
      setNotice(
        t('library.importedSeason', { title: result.season.title, count: result.games.length }),
      )
    }
    await refresh()
  }

  const actions: GameCardActions = {
    onPlay: (entry) => onPlay(entry.game.id),
    onEdit: (entry) => onEdit(entry.game.id),
    onExport: (entry) => exportGameFile(entry.game),
    onDuplicate: async (entry) => {
      const copy = await saveGame(duplicateGame(entry.game))
      // A copy stays in its original's season, right after it.
      const seasonId = seasonOf(entry.game.id)
      if (seasonId) await fileGame(copy.id, seasonId, entry.game.id)
      await refresh()
    },
    onDelete: async (entry) => {
      if (!confirm(t('library.confirmDelete', { title: entry.game.title }))) return
      await deleteGame(entry.game.id)
      await refresh()
    },
    onFile: async (entry, seasonId) => {
      await fileGame(entry.game.id, seasonId)
      await refresh()
    },
  }

  /* ------------------------------------------------------------- seasons */

  const handleNewSeason = async () => {
    const season = await saveSeason(
      newSeason(t('library.defaultSeason', { number: seasons.length + 1 })),
    )
    // A new season is empty, so a filter would hide it before it is named.
    setFilter(NO_FILTER)
    setRenaming(season.id)
    await refresh()
  }

  const handleRename = async (season: Season, title: string | null) => {
    setRenaming(null)
    if (title === null || title === season.title) return
    await saveSeason({ ...season, title })
    await refresh()
  }

  const handleNewEpisode = async (season: Season) => {
    const game = await saveGame(createEmptyGame())
    await fileGame(game.id, season.id)
    onEdit(game.id)
  }

  const handleExportSeason = (group: SeasonGroup) => {
    const byId = new Map((entries ?? []).map((entry) => [entry.game.id, entry.game]))
    const games = group.season.gameIds.flatMap((id) => byId.get(id) ?? [])
    exportSeasonFile(group.season, games)
  }

  const handleDeleteSeason = async (season: Season) => {
    if (!confirm(t('season.confirmDelete', { title: season.title }))) return
    await deleteSeason(season.id)
    await refresh()
  }

  const handleReorder = async (group: SeasonGroup, from: number, to: number) => {
    // Positions are among the episodes shown, which (unfiltered) are every
    // live game of the season; ids of deleted games are kept where they were.
    const live = group.episodes.map((episode) => episode.entry.game.id)
    moveItem(live, from, to)
    const liveSet = new Set(live)
    const queue = [...live]
    const gameIds = group.season.gameIds.map((id) => (liveSet.has(id) ? queue.shift()! : id))
    await saveSeason({ ...group.season, gameIds })
    await refresh()
  }

  /* -------------------------------------------------------------- render */

  const hasSeasons = seasons.length > 0
  const libraryEmpty = entries?.length === 0 && !hasSeasons
  const unsortedOpen = organized.filtering || !folded.has(UNSORTED)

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
          <button type="button" className="btn" onClick={() => void handleNewSeason()}>
            {t('library.newSeason')}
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

      {entries !== null && !libraryEmpty && (
        <LibraryToolbar
          filter={filter}
          sort={sort}
          languages={languages}
          onFilter={setFilter}
          onSort={setSort}
        />
      )}

      <div className={`${styles.list} scroll`}>
        {entries === null && <p className="muted">{t('library.loading')}</p>}

        {libraryEmpty && (
          <div className={`panel ${styles.empty}`}>
            <h2>{t('library.empty.title')}</h2>
            <p className="muted">{t('library.empty.body')}</p>
          </div>
        )}

        {organized.filtering && (
          <p className={`faint ${library.matches}`} role="status">
            {t('library.matches', { count: organized.shown })}
          </p>
        )}

        {organized.filtering && organized.shown === 0 && (
          <div className={`panel ${library.noMatch}`}>
            <p>{t('library.noMatch')}</p>
            <button type="button" className="btn" onClick={() => setFilter(NO_FILTER)}>
              {t('library.clearFilters')}
            </button>
          </div>
        )}

        {organized.seasons.map((group) => (
          <SeasonSection
            key={group.season.id}
            group={group}
            open={organized.filtering || !folded.has(group.season.id)}
            filtering={organized.filtering}
            renaming={renaming === group.season.id}
            onToggle={() => toggleFolded(group.season.id)}
            onStartRename={() => {
              unfold(group.season.id)
              setRenaming(group.season.id)
            }}
            onRename={(title) => void handleRename(group.season, title)}
            onNewEpisode={() => void handleNewEpisode(group.season)}
            onExport={() => handleExportSeason(group)}
            onDelete={() => void handleDeleteSeason(group.season)}
            onReorder={(from, to) => void handleReorder(group, from, to)}
            renderEpisode={(episode, reorder) => (
              <GameCard
                key={episode.entry.game.id}
                entry={episode.entry}
                episode={episode.number}
                seasons={seasons}
                seasonId={group.season.id}
                actions={actions}
                grip={reorder?.handle(
                  episode.number - 1,
                  t('season.reorder', { number: episode.number }),
                )}
                itemProps={reorder?.itemProps(episode.number - 1)}
              />
            )}
          />
        ))}

        {organized.unsorted.length > 0 && (
          <section className={library.section} aria-label={t('library.unsorted')}>
            {hasSeasons && (
              <header className={library.sectionHeader}>
                <button
                  type="button"
                  className={library.toggle}
                  aria-expanded={unsortedOpen}
                  disabled={organized.filtering}
                  onClick={() => toggleFolded(UNSORTED)}
                >
                  <span className={library.chevron} aria-hidden>
                    ▸
                  </span>
                  <h2 className={library.sectionTitle}>{t('library.unsorted')}</h2>
                </button>
              </header>
            )}
            {(unsortedOpen || !hasSeasons) && (
              <div className={library.episodes}>
                {organized.unsorted.map((entry) => (
                  <GameCard
                    key={entry.game.id}
                    entry={entry}
                    seasons={seasons}
                    seasonId={null}
                    actions={actions}
                  />
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  )
}

function readSort(): LibrarySort {
  const stored = readPref(SORT_KEY)
  return LIBRARY_SORTS.find((sort) => sort === stored) ?? 'edited'
}

function readFolded(): Set<string> {
  try {
    const stored: unknown = JSON.parse(readPref(FOLDED_KEY) ?? '[]')
    return new Set(Array.isArray(stored) ? stored.filter((id) => typeof id === 'string') : [])
  } catch {
    return new Set()
  }
}

function readPref(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writePref(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // The choice still holds for this page; it just will not outlive it.
  }
}
