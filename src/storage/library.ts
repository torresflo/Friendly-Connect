import { del, get, keys, set } from 'idb-keyval'
import { gameFileSchema, validateGame, type GameFile } from '@/engine/schema'
import { parseGameFile } from './file'

/**
 * The game library, persisted in IndexedDB. One key per game so saving a game
 * never rewrites the whole library.
 */

const PREFIX = 'game:'
const SEEDED_FLAG = 'seeded'

function keyFor(id: string): string {
  return `${PREFIX}${id}`
}

export type LibraryEntry = {
  game: GameFile
  /** Empty when the game is ready to play. */
  problems: number
}

export async function listGames(): Promise<LibraryEntry[]> {
  const allKeys = (await keys()) as string[]
  const gameKeys = allKeys.filter(
    (key) => typeof key === 'string' && key.startsWith(PREFIX),
  )

  const entries: LibraryEntry[] = []
  for (const key of gameKeys) {
    const raw = await get(key)
    const parsed = gameFileSchema.safeParse(raw)
    // A game may be saved mid-edit and fail validation; it still belongs in
    // the library so it can be finished. Only unreadable records are dropped.
    if (parsed.success) {
      entries.push({ game: parsed.data, problems: validateGame(parsed.data).length })
    } else if (isGameShaped(raw)) {
      entries.push({ game: raw as GameFile, problems: validateGame(raw).length })
    }
  }

  return entries.sort((a, b) =>
    (b.game.updatedAt ?? b.game.createdAt).localeCompare(a.game.updatedAt ?? a.game.createdAt),
  )
}

/** Loose check: enough structure to open in the editor. */
function isGameShaped(raw: unknown): boolean {
  return (
    typeof raw === 'object' &&
    raw !== null &&
    'id' in raw &&
    'rounds' in raw &&
    typeof (raw as { id: unknown }).id === 'string'
  )
}

export async function loadGame(id: string): Promise<GameFile | null> {
  const raw = await get(keyFor(id))
  if (raw === undefined) return null
  const parsed = gameFileSchema.safeParse(raw)
  if (parsed.success) return parsed.data
  return isGameShaped(raw) ? (raw as GameFile) : null
}

/** Saves a game, stamping updatedAt. Accepts work-in-progress games. */
export async function saveGame(game: GameFile): Promise<GameFile> {
  const stamped: GameFile = { ...game, updatedAt: new Date().toISOString() }
  await set(keyFor(stamped.id), stamped)
  return stamped
}

export async function deleteGame(id: string): Promise<void> {
  await del(keyFor(id))
}

/**
 * Copies the bundled sample game into the library the first time the app runs,
 * so play mode is testable before anything has been authored. Failing to fetch
 * it is not an error - the app works fine with an empty library.
 */
export async function seedSampleGame(): Promise<void> {
  if (await get(SEEDED_FLAG)) return
  await set(SEEDED_FLAG, true)

  try {
    const response = await fetch('/sample-game.oc.json')
    if (!response.ok) return
    const result = parseGameFile(await response.text())
    if (!result.ok) {
      console.warn('Bundled sample game failed validation:', result.error)
      return
    }
    // Never clobber a game the user already has under that id.
    if ((await get(keyFor(result.game.id))) === undefined) {
      await saveGame(result.game)
    }
  } catch (error) {
    console.warn('Could not load the bundled sample game:', error)
  }
}
