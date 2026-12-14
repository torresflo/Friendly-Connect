import { del, get, keys, set } from 'idb-keyval'
import { z } from 'zod'

/**
 * Seasons: the library's own folders. A season is an ordered list of game ids
 * kept in IndexedDB beside the games (`season:<id>`); the games themselves
 * never know which season they are in, so a `.oc.json` file is the same
 * whether or not it was ever filed, and every game written before seasons
 * existed simply sits in "Unsorted".
 *
 * A game is in at most one season. Every write here keeps it that way, and
 * `organizeLibrary` settles any record that disagrees (first season wins).
 * The episode number is the position in `gameIds`: never stored.
 */

const PREFIX = 'season:'

export const seasonSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  createdAt: z.string(),
  gameIds: z.array(z.string()),
})

export type Season = z.infer<typeof seasonSchema>

function keyFor(id: string): string {
  return `${PREFIX}${id}`
}

/** Every readable season, oldest first. Unreadable records are skipped. */
export async function listSeasons(): Promise<Season[]> {
  const allKeys = (await keys()) as unknown[]
  const seasons: Season[] = []
  for (const key of allKeys) {
    if (typeof key !== 'string' || !key.startsWith(PREFIX)) continue
    const parsed = seasonSchema.safeParse(await get(key))
    if (parsed.success) seasons.push(parsed.data)
  }
  return seasons.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

export async function saveSeason(season: Season): Promise<Season> {
  await set(keyFor(season.id), season)
  return season
}

export function newSeason(title: string): Season {
  return {
    id: `season-${Math.random().toString(36).slice(2, 10)}`,
    title,
    createdAt: new Date().toISOString(),
    gameIds: [],
  }
}

/** Deletes the season only: its games stay in the library, unsorted. */
export async function deleteSeason(id: string): Promise<void> {
  await del(keyFor(id))
}

/**
 * Files a game in a season (or in none, with `null`), taking it out of any
 * other. It goes at the end, or straight after `after` when that is one of
 * the season's episodes.
 */
export async function fileGame(
  gameId: string,
  seasonId: string | null,
  after?: string,
): Promise<void> {
  for (const season of await listSeasons()) {
    const without = season.gameIds.filter((id) => id !== gameId)
    let gameIds = without
    if (season.id === seasonId) {
      const at = after === undefined ? -1 : without.indexOf(after)
      gameIds =
        at === -1
          ? [...without, gameId]
          : [...without.slice(0, at + 1), gameId, ...without.slice(at + 1)]
    }
    if (!sameList(gameIds, season.gameIds)) await saveSeason({ ...season, gameIds })
  }
}

/** Takes a deleted game out of whichever season held it. */
export async function forgetGame(gameId: string): Promise<void> {
  await fileGame(gameId, null)
}

/**
 * Writes a whole season, as an imported one, and takes its games out of every
 * other season so none ends up filed twice.
 */
export async function replaceSeason(season: Season): Promise<void> {
  const claimed = new Set(season.gameIds)
  for (const other of await listSeasons()) {
    if (other.id === season.id) continue
    const gameIds = other.gameIds.filter((id) => !claimed.has(id))
    if (gameIds.length !== other.gameIds.length) await saveSeason({ ...other, gameIds })
  }
  await saveSeason(season)
}

function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index])
}
