import type { GameLanguage } from '@/engine/schema'
import type { LibraryEntry } from './library'
import type { Season } from './seasons'

/**
 * How the library screen lays out what is stored: seasons with their
 * episodes, then whatever is in no season, with the sort and filters applied.
 * Pure, so it is tested without IndexedDB or a DOM.
 *
 * The sort orders the unsorted games and the seasons themselves. Episodes keep
 * their season's order whatever the sort, since that order is the season, and
 * keep their number when a filter hides the ones around them.
 */

export const LIBRARY_SORTS = ['edited', 'created', 'title'] as const
export type LibrarySort = (typeof LIBRARY_SORTS)[number]

export const STATUS_FILTERS = ['all', 'ready', 'draft'] as const
export type StatusFilter = (typeof STATUS_FILTERS)[number]

export type LibraryFilter = {
  /** Matched against game titles, authors and season titles. */
  query: string
  status: StatusFilter
  language: GameLanguage | 'all'
}

export const NO_FILTER: LibraryFilter = { query: '', status: 'all', language: 'all' }

export type Episode = {
  entry: LibraryEntry
  /** 1-based position in the whole season, filtered or not. */
  number: number
}

export type SeasonGroup = {
  season: Season
  /** The episodes that pass the filter, in season order. */
  episodes: Episode[]
  /** Every episode, whatever the filter. */
  total: number
  ready: number
}

export type OrganizedLibrary = {
  seasons: SeasonGroup[]
  unsorted: LibraryEntry[]
  filtering: boolean
  /** Games that pass the filter, across seasons and unsorted. */
  shown: number
}

export function isFiltering(filter: LibraryFilter): boolean {
  return filter.query.trim() !== '' || filter.status !== 'all' || filter.language !== 'all'
}

export function organizeLibrary(
  entries: LibraryEntry[],
  seasons: Season[],
  sort: LibrarySort,
  filter: LibraryFilter,
  locale?: string,
): OrganizedLibrary {
  const byId = new Map(entries.map((entry) => [entry.game.id, entry]))
  const filed = new Set<string>()
  const query = fold(filter.query.trim())
  const compareText = (a: string, b: string) =>
    a.localeCompare(b, locale, { numeric: true, sensitivity: 'base' })

  const passesFacets = (entry: LibraryEntry) =>
    (filter.status === 'all' || (filter.status === 'ready') === (entry.problems === 0)) &&
    (filter.language === 'all' || (entry.game.language ?? 'en') === filter.language)
  const passesQuery = (entry: LibraryEntry) =>
    query === '' ||
    fold(entry.game.title).includes(query) ||
    fold(entry.game.author ?? '').includes(query)

  const groups: (SeasonGroup & { edited: string })[] = []
  for (const season of seasons) {
    // Ids of deleted games are skipped, and a game filed twice stays in the
    // first season that claims it.
    const all = season.gameIds.flatMap((id) => {
      const entry = byId.get(id)
      if (!entry || filed.has(id)) return []
      filed.add(id)
      return [entry]
    })
    // A season found by its own title shows all of itself, to the other filters.
    const titleMatches = query !== '' && fold(season.title).includes(query)
    const episodes = all
      .map((entry, index) => ({ entry, number: index + 1 }))
      .filter(({ entry }) => passesFacets(entry) && (titleMatches || passesQuery(entry)))

    groups.push({
      season,
      episodes,
      total: all.length,
      ready: all.filter((entry) => entry.problems === 0).length,
      edited: all.reduce((latest, entry) => maxIso(latest, editedAt(entry)), season.createdAt),
    })
  }

  const filtering = isFiltering(filter)
  const visible = groups.filter((group) => !filtering || group.episodes.length > 0)
  visible.sort((a, b) => {
    if (sort === 'title') return compareText(a.season.title, b.season.title)
    if (sort === 'created') return b.season.createdAt.localeCompare(a.season.createdAt)
    return b.edited.localeCompare(a.edited)
  })

  const unsorted = entries
    .filter((entry) => !filed.has(entry.game.id) && passesFacets(entry) && passesQuery(entry))
    .sort((a, b) => {
      if (sort === 'title') return compareText(a.game.title, b.game.title)
      if (sort === 'created') return b.game.createdAt.localeCompare(a.game.createdAt)
      return editedAt(b).localeCompare(editedAt(a))
    })

  return {
    seasons: visible.map(({ edited: _, ...group }) => group),
    unsorted,
    filtering,
    shown: unsorted.length + visible.reduce((sum, group) => sum + group.episodes.length, 0),
  }
}

/** The languages present, so the language filter is offered only when it can narrow. */
export function languagesIn(entries: LibraryEntry[]): GameLanguage[] {
  return [...new Set(entries.map((entry) => entry.game.language ?? 'en'))].sort()
}

function editedAt(entry: LibraryEntry): string {
  return entry.game.updatedAt ?? entry.game.createdAt
}

function maxIso(a: string, b: string): string {
  return a.localeCompare(b) >= 0 ? a : b
}

/** Lower case without accents, so "eclair" finds "Éclair". */
function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}
