import { GLYPH_IDS } from '@/engine/glyphs'
import { randomSeed } from '@/engine/rng'
import { getLang, t } from '@/i18n'
import {
  MIN_MISSING_VOWELS_GROUPS,
  SCHEMA_VERSION,
  blankClueBody,
  gameFileSchema,
  type ClueKind,
  type GameFile,
  type MissingVowelsGroup,
  type Tiebreak,
} from '@/engine/schema'
import { z } from 'zod'
import { seasonSchema, type Season } from './seasons'

/**
 * Import and export of .oc.json files, and of seasons (.ocs.json), which are
 * games bundled in order. The schema in engine/schema.ts is the gatekeeper:
 * nothing enters the app without passing it, one game at a time.
 */

export const FILE_EXTENSION = '.oc.json'

export type ImportResult =
  | { ok: true; game: GameFile }
  | { ok: false; error: string }

/** Parses and validates a .oc.json payload. Never throws. */
export function parseGameFile(text: string): ImportResult {
  const raw = parseJson(text)
  return 'error' in raw ? { ok: false, error: raw.error } : parseGameValue(raw.value)
}

function parseJson(text: string): { value: unknown } | { error: string } {
  try {
    return { value: JSON.parse(text) }
  } catch (error) {
    return { error: t('import.notJson', { message: (error as Error).message }) }
  }
}

/** A game already out of its JSON: one file's whole content, or one episode of a season. */
function parseGameValue(raw: unknown): ImportResult {
  if (typeof raw === 'object' && raw !== null && 'schemaVersion' in raw) {
    const version = (raw as { schemaVersion: unknown }).schemaVersion
    if (typeof version === 'number' && version > SCHEMA_VERSION) {
      return {
        ok: false,
        error: t('import.newer', { version, current: SCHEMA_VERSION }),
      }
    }
  }

  const result = gameFileSchema.safeParse(migrateGameFile(raw))
  if (!result.success) {
    const lines = result.error.issues
      .slice(0, 6)
      .map((issue) => `  ${issue.path.join('.') || '(root)'}: ${issue.message}`)
    const more = result.error.issues.length - lines.length
    return {
      ok: false,
      error:
        `${t('import.invalid')}\n${lines.join('\n')}` +
        (more > 0 ? `\n  ${t('import.more', { count: more })}` : ''),
    }
  }

  return { ok: true, game: result.data }
}

/* --------------------------------------------------------------- seasons */

/**
 * A season travels as one file holding its games in episode order. Games keep
 * their ids, so importing a season over itself replaces it, exactly as
 * importing a game over itself does; `gameIds` is not written because the
 * order of `games` already says it.
 */
export const SEASON_FILE_EXTENSION = '.ocs.json'
const SEASON_FORMAT = 'friendly-connect-season'
const SEASON_FORMAT_VERSION = 1

const seasonFileSchema = z.object({
  format: z.literal(SEASON_FORMAT),
  formatVersion: z.number(),
  season: seasonSchema.omit({ gameIds: true }),
  games: z.array(z.unknown()),
})

export type LibraryImport =
  | { ok: true; kind: 'game'; game: GameFile }
  | { ok: true; kind: 'season'; season: Season; games: GameFile[] }
  | { ok: false; error: string }

/**
 * Either kind of file the library takes. A season is all or nothing: one
 * episode that fails turns the whole file away, naming that episode.
 */
export function parseLibraryFile(text: string): LibraryImport {
  const raw = parseJson(text)
  if ('error' in raw) return { ok: false, error: raw.error }
  const value = raw.value
  const isSeason =
    typeof value === 'object' &&
    value !== null &&
    (value as { format?: unknown }).format === SEASON_FORMAT

  if (!isSeason) {
    const result = parseGameValue(value)
    return result.ok ? { ok: true, kind: 'game', game: result.game } : result
  }

  const file = seasonFileSchema.safeParse(value)
  if (!file.success) return { ok: false, error: t('import.season.invalid') }
  if (file.data.formatVersion > SEASON_FORMAT_VERSION) {
    return { ok: false, error: t('import.season.newer') }
  }

  const games: GameFile[] = []
  for (const [index, raw] of file.data.games.entries()) {
    const result = parseGameValue(raw)
    if (!result.ok) {
      const title = (raw as { title?: unknown } | null)?.title
      return {
        ok: false,
        error: t('import.season.episode', {
          number: index + 1,
          title: typeof title === 'string' ? title : '?',
          error: result.error,
        }),
      }
    }
    games.push(result.game)
  }

  return {
    ok: true,
    kind: 'season',
    season: { ...file.data.season, gameIds: games.map((game) => game.id) },
    games,
  }
}

/** A season and its games, in episode order, as the file holds them. */
export function seasonFile(season: Season, games: GameFile[]): z.infer<typeof seasonFileSchema> {
  return {
    format: SEASON_FORMAT,
    formatVersion: SEASON_FORMAT_VERSION,
    season: { id: season.id, title: season.title, createdAt: season.createdAt },
    games,
  }
}

/** Downloads a season as one file. */
export function exportSeasonFile(season: Season, games: GameFile[]): void {
  download(seasonFile(season, games), `${slugify(season.title, 'season')}${SEASON_FILE_EXTENSION}`)
}

/* ------------------------------------------------------------- migration */

/**
 * Brings an older file up to the current schema, so a game written last season
 * still opens. Anything that is not a game object is handed straight back for
 * the schema to turn away with its own message.
 *
 * Schema 1 wrote a `kind` on every clue of rounds 1 and 2; schema 2 writes one
 * on the question instead, because a question is all words, all pictures or all
 * music. A version 1 puzzle takes the kind of its first clue, which is what
 * every unmixed one already was, and every unmixed one comes through whole.
 *
 * The mixture is the one thing schema 1 could say that schema 2 cannot, and
 * there is nothing that turns a sentence into a photograph - so a clue of some
 * other kind arrives blank, and is then reported by name, in the same words a
 * clue nobody ever wrote gets.
 *
 * Exported because the library holds parsed games too: a game already in
 * IndexedDB has never been through `parseGameFile` and needs the same lift.
 */
export function migrateGameFile(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return raw
  const version = (raw as { schemaVersion?: unknown }).schemaVersion
  if (typeof version !== 'number' || version >= SCHEMA_VERSION) return raw

  const game = structuredClone(raw) as Record<string, unknown>
  const rounds = game.rounds
  if (typeof rounds === 'object' && rounds !== null) {
    for (const round of ['connections', 'sequences'] as const) {
      const puzzles = (rounds as Record<string, unknown>)[round]
      if (Array.isArray(puzzles)) puzzles.forEach(liftPuzzleKind)
    }
  }

  game.schemaVersion = SCHEMA_VERSION
  return game
}

/** One version 1 puzzle, in place: the clues' kind moves up onto the question. */
function liftPuzzleKind(puzzle: unknown): void {
  if (typeof puzzle !== 'object' || puzzle === null) return
  const target = puzzle as Record<string, unknown>
  if (typeof target.kind === 'string') return

  const clues = Array.isArray(target.clues) ? target.clues : []
  const kind = kindOf(clues[0])
  target.kind = kind
  target.clues = clues.map((clue) => bodyOf(clue, kind))
  if ('fourth' in target) target.fourth = bodyOf(target.fourth, kind)
}

function kindOf(clue: unknown): ClueKind {
  const kind = (clue as { kind?: unknown })?.kind
  return kind === 'image' || kind === 'audio' ? kind : 'text'
}

/** A version 1 clue with its `kind` removed - or a blank, if it was the odd one out. */
function bodyOf(clue: unknown, kind: ClueKind): unknown {
  if (typeof clue !== 'object' || clue === null || kindOf(clue) !== kind) {
    return blankClueBody(kind)
  }
  const body = { ...(clue as Record<string, unknown>) }
  delete body.kind
  return body
}

/** Opens the file picker and returns the chosen game or season, or null if cancelled. */
export function importLibraryFile(): Promise<LibraryImport | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json,application/json'
    input.addEventListener('change', () => {
      const file = input.files?.[0]
      if (!file) {
        resolve(null)
        return
      }
      file
        .text()
        .then((text) => resolve(parseLibraryFile(text)))
        .catch((error: Error) => resolve({ ok: false, error: error.message }))
    })
    // A cancelled picker fires no 'change' event in most browsers; the promise
    // simply never settles, which is harmless here since nothing awaits it
    // beyond the click handler.
    input.click()
  })
}

function slugify(title: string, fallback = 'game'): string {
  return (
    title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || fallback
  )
}

/** Downloads a game as a .oc.json file. */
export function exportGameFile(game: GameFile): void {
  download(game, `${slugify(game.title)}${FILE_EXTENSION}`)
}

function download(content: unknown, filename: string): void {
  const json = JSON.stringify(content, null, 2)
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Give the browser a moment to start the download before revoking.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/* ---------------------------------------------------------- new games */

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`
}

/**
 * A blank game: correctly shaped, deliberately not valid. Every field is
 * empty so the editor's validation panel lights up with exactly what is left
 * to fill in.
 */
export function createEmptyGame(title = t('library.untitled')): GameFile {
  // A new question is a question in words; the editor's kind selector is how
  // it becomes one in pictures or in music.
  const blankClue = () => blankClueBody('text')

  return {
    schemaVersion: SCHEMA_VERSION,
    id: uid('game'),
    title,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    // Most people write their questions in the language they read the app in;
    // the editor's Game info section is where to say otherwise.
    language: getLang(),
    rounds: {
      connections: GLYPH_IDS.map((glyph) => ({
        id: uid('conn'),
        glyph,
        kind: 'text',
        clues: [blankClue(), blankClue(), blankClue(), blankClue()],
        answer: '',
      })),
      sequences: GLYPH_IDS.map((glyph) => ({
        id: uid('seq'),
        glyph,
        kind: 'text',
        clues: [blankClue(), blankClue(), blankClue()],
        fourth: blankClue(),
        answer: '',
      })),
      walls: [emptyWall(), emptyWall()],
      missingVowels: Array.from({ length: MIN_MISSING_VOWELS_GROUPS }, emptyVowelsGroup),
      // Present and blank, so the editor asks for it by name rather than
      // reporting a missing field. A game that ends level needs it.
      tiebreak: emptyTiebreak(),
    },
  } as GameFile
}

/**
 * One blank Missing Vowels category. Exported because the editor adds them
 * beyond the four a new game starts with, and both ways in have to mint the
 * same shape and the same kind of ids.
 */
export function emptyVowelsGroup(): MissingVowelsGroup {
  return {
    id: uid('mv'),
    category: '',
    items: Array.from({ length: 4 }, () => ({ id: uid('mvi'), answer: '' })),
  } as MissingVowelsGroup
}

/**
 * A blank tiebreak clue. Exported for the same reason: the editor offers to add
 * one to a game written before sudden death existed, and the two ways in have
 * to agree.
 */
export function emptyTiebreak(): Tiebreak {
  return { id: uid('tb'), category: '', item: { id: uid('tbi'), answer: '' } }
}

function emptyWall() {
  return {
    id: uid('wall'),
    groups: Array.from({ length: 4 }, () => ({
      id: uid('grp'),
      connection: '',
      clues: ['', '', '', ''],
    })),
    layoutSeed: randomSeed(),
  }
}

/** A copy with a new id and title, so duplicating never collides. */
export function duplicateGame(game: GameFile): GameFile {
  const copy = structuredClone(game)
  copy.id = uid('game')
  copy.title = t('library.copy', { title: game.title })
  copy.createdAt = new Date().toISOString()
  copy.updatedAt = copy.createdAt
  return copy
}
