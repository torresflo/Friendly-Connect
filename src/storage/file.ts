import { GLYPH_IDS } from '@/engine/glyphs'
import { randomSeed } from '@/engine/rng'
import {
  MIN_MISSING_VOWELS_GROUPS,
  SCHEMA_VERSION,
  gameFileSchema,
  type GameFile,
  type MissingVowelsGroup,
  type Tiebreak,
} from '@/engine/schema'

/**
 * Import and export of .oc.json files. The schema in engine/schema.ts is the
 * gatekeeper: nothing enters the app without passing it.
 */

export const FILE_EXTENSION = '.oc.json'

export type ImportResult =
  | { ok: true; game: GameFile }
  | { ok: false; error: string }

/** Parses and validates a .oc.json payload. Never throws. */
export function parseGameFile(text: string): ImportResult {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (error) {
    return { ok: false, error: `Not valid JSON: ${(error as Error).message}` }
  }

  if (typeof raw === 'object' && raw !== null && 'schemaVersion' in raw) {
    const version = (raw as { schemaVersion: unknown }).schemaVersion
    if (typeof version === 'number' && version > SCHEMA_VERSION) {
      return {
        ok: false,
        error: `This file was made with a newer version of the app (schema ${version}, this app reads ${SCHEMA_VERSION}).`,
      }
    }
  }

  const result = gameFileSchema.safeParse(raw)
  if (!result.success) {
    const lines = result.error.issues
      .slice(0, 6)
      .map((issue) => `  ${issue.path.join('.') || '(root)'}: ${issue.message}`)
    const more = result.error.issues.length - lines.length
    return {
      ok: false,
      error:
        `This file does not look like an Friendly Connect game:\n${lines.join('\n')}` +
        (more > 0 ? `\n  ...and ${more} more problem${more === 1 ? '' : 's'}` : ''),
    }
  }

  return { ok: true, game: result.data }
}

/** Opens the file picker and returns the chosen game, or null if cancelled. */
export function importGameFile(): Promise<ImportResult | null> {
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
        .then((text) => resolve(parseGameFile(text)))
        .catch((error: Error) => resolve({ ok: false, error: error.message }))
    })
    // A cancelled picker fires no 'change' event in most browsers; the promise
    // simply never settles, which is harmless here since nothing awaits it
    // beyond the click handler.
    input.click()
  })
}

function slugify(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'game'
  )
}

/** Downloads a game as a .oc.json file. */
export function exportGameFile(game: GameFile): void {
  const json = JSON.stringify(game, null, 2)
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${slugify(game.title)}${FILE_EXTENSION}`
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
export function createEmptyGame(title = 'Untitled game'): GameFile {
  const blankClue = () => ({ kind: 'text' as const, text: '' })

  return {
    schemaVersion: SCHEMA_VERSION,
    id: uid('game'),
    title,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    rounds: {
      connections: GLYPH_IDS.map((glyph) => ({
        id: uid('conn'),
        glyph,
        clues: [blankClue(), blankClue(), blankClue(), blankClue()],
        answer: '',
      })),
      sequences: GLYPH_IDS.map((glyph) => ({
        id: uid('seq'),
        glyph,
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
  copy.title = `${game.title} (copy)`
  copy.createdAt = new Date().toISOString()
  copy.updatedAt = copy.createdAt
  return copy
}
