import { z } from 'zod'
import { GLYPH_IDS } from './glyphs'

/**
 * The .oc.json game file format. This module is the single source of truth:
 * every type below is inferred from its schema with z.infer, never written by
 * hand alongside it. The same schemas validate imported files and drive the
 * editor's validation panel.
 */

export const SCHEMA_VERSION = 1

export const glyphIdSchema = z.enum(GLYPH_IDS)

/* ------------------------------------------------------------------ clues */

/**
 * A clue is a tagged union so a puzzle can mix text with the show's picture
 * and music questions. Media is stored as a data URL to keep the game file a
 * single portable artefact.
 */
export const clueSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('text'),
    text: z.string().min(1, 'Clue text is required'),
  }),
  z.object({
    kind: z.literal('image'),
    dataUrl: z.string().startsWith('data:', 'Image must be an embedded data URL'),
    alt: z.string().optional(),
  }),
  z.object({
    kind: z.literal('audio'),
    dataUrl: z.string().startsWith('data:', 'Audio must be an embedded data URL'),
    label: z.string().optional(),
  }),
])

/* ------------------------------------------ round 1 & 2: clue-set puzzles */

export const connectionPuzzleSchema = z.object({
  id: z.string().min(1),
  glyph: glyphIdSchema,
  clues: z.tuple([clueSchema, clueSchema, clueSchema, clueSchema]),
  answer: z.string().min(1, 'An answer is required'),
  notes: z.string().optional(),
})

export const sequencePuzzleSchema = z.object({
  id: z.string().min(1),
  glyph: glyphIdSchema,
  /** Only three are shown; the team must say what comes fourth. */
  clues: z.tuple([clueSchema, clueSchema, clueSchema]),
  /** Revealed once the question is over. */
  fourth: clueSchema,
  answer: z.string().min(1, 'An answer is required'),
  notes: z.string().optional(),
})

/* ------------------------------------------------ round 3: connecting wall */

export const wallGroupSchema = z.object({
  id: z.string().min(1),
  connection: z.string().min(1, 'A connection is required'),
  clues: z.tuple([
    z.string().min(1),
    z.string().min(1),
    z.string().min(1),
    z.string().min(1),
  ]),
  /** For the host's eyes: what to accept when the team names this connection. */
  notes: z.string().optional(),
})

export const wallSchema = z.object({
  id: z.string().min(1),
  groups: z.tuple([wallGroupSchema, wallGroupSchema, wallGroupSchema, wallGroupSchema]),
  /** Seeds the tile shuffle so the layout is stable between sessions. */
  layoutSeed: z.number().int().nonnegative(),
})

/* ------------------------------------------------ round 4: missing vowels */

/** The round the show plays is four categories; a game may carry more. */
export const MIN_MISSING_VOWELS_GROUPS = 4

export const missingVowelsItemSchema = z.object({
  id: z.string().min(1),
  answer: z.string().min(1, 'An answer is required'),
  /**
   * Optional hand-written spacing. When absent the displayed string is derived
   * from `answer` - see engine/vowels.ts. Never store the derived value.
   */
  displayOverride: z.string().optional(),
})

export const missingVowelsGroupSchema = z.object({
  id: z.string().min(1),
  category: z.string().min(1, 'A category is required'),
  items: z.tuple([
    missingVowelsItemSchema,
    missingVowelsItemSchema,
    missingVowelsItemSchema,
    missingVowelsItemSchema,
  ]),
})

/**
 * The spare clue, for a match that ends level. One Missing Vowels clue with a
 * category all of its own - a category of four would be a fifth round-4 group,
 * and sudden death needs exactly one question.
 */
export const tiebreakSchema = z.object({
  id: z.string().min(1),
  category: z.string().min(1, 'A category is required'),
  item: missingVowelsItemSchema,
})

/* ------------------------------------------------------------- game file */

export const roundsSchema = z.object({
  /** Six puzzles, one per hieroglyph. */
  connections: z.array(connectionPuzzleSchema).length(6),
  sequences: z.array(sequencePuzzleSchema).length(6),
  /** Exactly two - one per team. */
  walls: z.tuple([wallSchema, wallSchema]),
  /**
   * Four categories is the round as it is played on the show, and the floor
   * here - a host who wants a longer round can add as many as the clock will
   * carry. The reducer walks the array, so nothing downstream counts them.
   */
  missingVowels: z
    .array(missingVowelsGroupSchema)
    .min(MIN_MISSING_VOWELS_GROUPS, 'At least four categories are required'),
  /**
   * Optional in the *shape*, required to play - `crossFieldIssues` reports its
   * absence. Every .oc.json written before sudden death existed is still a
   * valid file and still imports; it is simply not playable until the clue is
   * written, exactly like a game with a blank answer in it.
   */
  tiebreak: tiebreakSchema.optional(),
})

export const gameFileSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  id: z.string().min(1),
  title: z.string().min(1, 'A title is required'),
  createdAt: z.string(),
  updatedAt: z.string().optional(),
  author: z.string().optional(),
  rounds: roundsSchema,
})

/* ------------------------------------------------------ inferred types */

export type Clue = z.infer<typeof clueSchema>
export type ConnectionPuzzle = z.infer<typeof connectionPuzzleSchema>
export type SequencePuzzle = z.infer<typeof sequencePuzzleSchema>
export type WallGroup = z.infer<typeof wallGroupSchema>
export type Wall = z.infer<typeof wallSchema>
export type MissingVowelsItem = z.infer<typeof missingVowelsItemSchema>
export type MissingVowelsGroup = z.infer<typeof missingVowelsGroupSchema>
export type Tiebreak = z.infer<typeof tiebreakSchema>
export type Rounds = z.infer<typeof roundsSchema>
export type GameFile = z.infer<typeof gameFileSchema>

/* -------------------------------------------------------- validation API */

export type ValidationIssue = {
  /** Dotted path into the game file, e.g. "rounds.sequences.2.clues.1". */
  path: string
  message: string
  /** Which editor section to jump to. */
  section: 'info' | 'connections' | 'sequences' | 'walls' | 'missingVowels'
}

function sectionForPath(path: (string | number)[]): ValidationIssue['section'] {
  if (path[0] === 'rounds') {
    const round = path[1]
    if (round === 'connections') return 'connections'
    if (round === 'sequences') return 'sequences'
    if (round === 'walls') return 'walls'
    // The tiebreak is a Missing Vowels clue, so it is edited - and reported -
    // with the rest of round 4.
    if (round === 'missingVowels' || round === 'tiebreak') return 'missingVowels'
  }
  return 'info'
}

/**
 * Full validation: the Zod schema plus the cross-field rules Zod cannot see.
 * Returns [] when the game is playable.
 */
export function validateGame(game: unknown): ValidationIssue[] {
  const result = gameFileSchema.safeParse(game)
  const issues: ValidationIssue[] = []

  if (!result.success) {
    for (const issue of result.error.issues) {
      issues.push({
        path: issue.path.join('.'),
        message: issue.message,
        section: sectionForPath(issue.path as (string | number)[]),
      })
    }
  }

  // Cross-field rules run either way. A half-finished game is exactly when
  // "this clue is in two groups" is most useful, and waiting for the schema to
  // pass first would hide it until the game was otherwise perfect.
  issues.push(...crossFieldIssues(result.success ? result.data : game))
  return issues
}

/**
 * Rules that need more than one field to check, and that Zod cannot express -
 * plus the one rule Zod is deliberately not given, the tiebreak clue. A file
 * written before sudden death existed has to keep importing, so the field is
 * optional in the schema and required here instead.
 *
 * Takes `unknown` and navigates defensively so it also works on a game that is
 * still being typed in.
 */
export function crossFieldIssues(game: unknown): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const rounds = (game as { rounds?: unknown })?.rounds
  if (typeof rounds !== 'object' || rounds === null) return issues

  // Every match has to end with a winner, so every game carries the spare clue
  // that produces one. An empty one is the schema's business, not this rule's.
  if ((rounds as Record<string, unknown>).tiebreak === undefined) {
    issues.push({
      path: 'rounds.tiebreak',
      message: 'A tiebreak clue is required - it decides a match that ends level',
      section: 'missingVowels',
    })
  }

  // Each hieroglyph must be used exactly once per round, or the picker breaks.
  for (const round of ['connections', 'sequences'] as const) {
    const puzzles = (rounds as Record<string, unknown>)[round]
    if (!Array.isArray(puzzles)) continue

    const seen = new Map<string, number>()
    for (const puzzle of puzzles) {
      const glyph = (puzzle as { glyph?: unknown })?.glyph
      if (typeof glyph === 'string') seen.set(glyph, (seen.get(glyph) ?? 0) + 1)
    }
    for (const glyph of GLYPH_IDS) {
      const count = seen.get(glyph) ?? 0
      if (count !== 1) {
        issues.push({
          path: `rounds.${round}`,
          message: `${glyph} is used ${count} times - each hieroglyph must be used exactly once`,
          section: round,
        })
      }
    }
  }

  // A clue appearing in two groups makes the wall genuinely unsolvable.
  const walls = (rounds as Record<string, unknown>).walls
  if (!Array.isArray(walls)) return issues

  walls.forEach((wall, wallIndex) => {
    const groups = (wall as { groups?: unknown })?.groups
    if (!Array.isArray(groups)) return

    const seen = new Map<string, number>()
    for (const group of groups) {
      const clues = (group as { clues?: unknown })?.clues
      if (!Array.isArray(clues)) continue
      for (const clue of clues) {
        if (typeof clue !== 'string') continue
        const key = clue.trim().toLowerCase()
        // Blank cells are reported by the schema; do not double up here.
        if (key === '') continue
        seen.set(key, (seen.get(key) ?? 0) + 1)
      }
    }
    for (const [clue, count] of seen) {
      if (count > 1) {
        issues.push({
          path: `rounds.walls.${wallIndex}`,
          message: `"${clue}" appears in ${count} groups - the wall would be unsolvable`,
          section: 'walls',
        })
      }
    }
  })

  return issues
}

export function isPlayable(game: unknown): game is GameFile {
  return validateGame(game).length === 0
}
