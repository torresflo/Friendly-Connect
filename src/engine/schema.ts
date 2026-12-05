import { z } from 'zod'
import { GLYPH_IDS } from './glyphs'

/**
 * The .oc.json game file format. This module is the single source of truth:
 * every type below is inferred from its schema with z.infer, never written by
 * hand alongside it. The same schemas validate imported files and drive the
 * editor's validation panel.
 */

export const SCHEMA_VERSION = 2

export const glyphIdSchema = z.enum(GLYPH_IDS)

/**
 * The language the game's own words are written in - not the interface's,
 * which is a per-browser preference. It decides what Missing Vowels strips
 * (French counts Y as a vowel). Optional: a file without one is English, which
 * every file written before the field existed was.
 */
export const GAME_LANGUAGES = ['en', 'fr'] as const
export const gameLanguageSchema = z.enum(GAME_LANGUAGES)

/* ------------------------------------------------------------------ clues */

/** Words, the show's picture question, or its music question. */
export const CLUE_KINDS = ['text', 'image', 'audio'] as const
export const clueKindSchema = z.enum(CLUE_KINDS)

/**
 * What one clue *stores*, per kind - and deliberately not which kind it is.
 * The kind belongs to the question: a question is all words, all pictures or
 * all music, never a mixture, so it is written down once, on the puzzle.
 *
 * Media is stored as a data URL to keep the game file a single portable
 * artefact.
 *
 * A picture or a piece of music says what it is only to whoever recognised it,
 * so both carry an optional `caption`: the one line the host writes to name the
 * thing - "Venus", "The Blue Danube" - shown over the clue when the answer goes
 * up and never a moment before. A word clue has none, because a word is already
 * its own caption. It is one field and not two because it is one job: what the
 * clue *was*, once it no longer matters that the room could not tell.
 *
 * It is deliberately not the `<img alt>`: alt text is in the DOM from the
 * moment the picture is revealed, and this is the answer.
 */
const clueBodies = {
  text: z.object({ text: z.string().min(1, 'issue.clueText') }),
  image: z.object({
    dataUrl: z.string().startsWith('data:', 'issue.imageData'),
    caption: z.string().optional(),
  }),
  audio: z.object({
    dataUrl: z.string().startsWith('data:', 'issue.audioData'),
    caption: z.string().optional(),
  }),
} as const

/* ------------------------------------------ round 1 & 2: clue-set puzzles */

const puzzleFields = {
  id: z.string().min(1),
  glyph: glyphIdSchema,
  answer: z.string().min(1, 'issue.answer'),
  notes: z.string().optional(),
}

/**
 * A puzzle is a union discriminated on `kind`, one variant per clue kind, so
 * the shape itself refuses a picture dropped in among three words. That is the
 * whole point of storing the kind up here: the editor asks once, per question,
 * and every clue below follows.
 */
const connectionOf = <K extends ClueKind>(kind: K) => {
  const body = clueBodies[kind]
  return z.object({
    ...puzzleFields,
    kind: z.literal(kind),
    clues: z.tuple([body, body, body, body]),
  })
}

const sequenceOf = <K extends ClueKind>(kind: K) => {
  const body = clueBodies[kind]
  return z.object({
    ...puzzleFields,
    kind: z.literal(kind),
    /** Only three are shown; the team must say what comes fourth. */
    clues: z.tuple([body, body, body]),
    /** Revealed once the question is over. */
    fourth: body,
  })
}

export const connectionPuzzleSchema = z.discriminatedUnion('kind', [
  connectionOf('text'),
  connectionOf('image'),
  connectionOf('audio'),
])

export const sequencePuzzleSchema = z.discriminatedUnion('kind', [
  sequenceOf('text'),
  sequenceOf('image'),
  sequenceOf('audio'),
])

/* ------------------------------------------------ round 3: connecting wall */

export const wallGroupSchema = z.object({
  id: z.string().min(1),
  connection: z.string().min(1, 'issue.connection'),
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
  answer: z.string().min(1, 'issue.answer'),
  /**
   * Optional hand-written spacing. When absent the displayed string is derived
   * from `answer` - see engine/vowels.ts. Never store the derived value.
   */
  displayOverride: z.string().optional(),
})

export const missingVowelsGroupSchema = z.object({
  id: z.string().min(1),
  category: z.string().min(1, 'issue.category'),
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
  category: z.string().min(1, 'issue.category'),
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
    .min(MIN_MISSING_VOWELS_GROUPS, 'issue.minCategories'),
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
  title: z.string().min(1, 'issue.title'),
  createdAt: z.string(),
  updatedAt: z.string().optional(),
  author: z.string().optional(),
  language: gameLanguageSchema.optional(),
  rounds: roundsSchema,
})

/* ------------------------------------------------------ inferred types */

export type GameLanguage = z.infer<typeof gameLanguageSchema>
export type ClueKind = z.infer<typeof clueKindSchema>
type ClueBody<K extends ClueKind> = z.infer<(typeof clueBodies)[K]>
/** What a clue stores, whichever kind of question it belongs to. */
export type ClueBodies = { [K in ClueKind]: ClueBody<K> }[ClueKind]
/**
 * A clue as the boards draw it: one stored body wearing its question's kind.
 * Nothing stores this shape - `cluesOf` builds it - because a kind on every
 * clue is exactly what the kind on the question replaced.
 */
export type Clue = { [K in ClueKind]: { kind: K } & ClueBody<K> }[ClueKind]
export type ConnectionPuzzle = z.infer<typeof connectionPuzzleSchema>
export type SequencePuzzle = z.infer<typeof sequencePuzzleSchema>
/** A round 1 or round 2 question, whichever round it came from. */
export type ClueSetPuzzle = ConnectionPuzzle | SequencePuzzle
export type WallGroup = z.infer<typeof wallGroupSchema>
export type Wall = z.infer<typeof wallSchema>
export type MissingVowelsItem = z.infer<typeof missingVowelsItemSchema>
export type MissingVowelsGroup = z.infer<typeof missingVowelsGroupSchema>
export type Tiebreak = z.infer<typeof tiebreakSchema>
export type Rounds = z.infer<typeof roundsSchema>
export type GameFile = z.infer<typeof gameFileSchema>

/* ------------------------------------------------- reading a puzzle's clues */

/*
 * The one seam between what is stored and what is drawn. `cluesOf` joins the
 * question's kind onto each body on the way out and `clueBody` takes it off
 * again on the way in, so the join happens in one place rather than on every
 * board. TypeScript cannot follow the correlation between a puzzle's kind and
 * its clues' shape through the union, which is what the two casts here are
 * for - and why they are here, once, rather than scattered.
 */

/** The clues of a puzzle, each carrying the puzzle's kind. */
export function cluesOf(puzzle: ClueSetPuzzle): Clue[] {
  const clues: Clue[] = []
  for (const body of puzzle.clues) clues.push({ kind: puzzle.kind, ...body } as Clue)
  return clues
}

/** Sequences' fourth clue - the one the team has to name. */
export function fourthClue(puzzle: SequencePuzzle): Clue {
  return { kind: puzzle.kind, ...puzzle.fourth } as Clue
}

/**
 * Every card the answer leaves on the board, Sequences' fourth included - the
 * order the host's playback buttons count in, and the one list where the card
 * the team had to name sits alongside the clues that led to it.
 */
export function answerClues(puzzle: ClueSetPuzzle): Clue[] {
  const clues = cluesOf(puzzle)
  return 'fourth' in puzzle ? [...clues, fourthClue(puzzle)] : clues
}

/** The stored half of a clue: everything except the kind, which is the question's. */
export function clueBody(clue: Clue): ClueBodies {
  const { kind, ...body } = clue
  return body
}

/** A clue with nothing in it yet, of the kind its question asks for. */
export function blankClueBody(kind: ClueKind): ClueBodies {
  return kind === 'text' ? { text: '' } : { dataUrl: '' }
}

/** True when a clue has had anything typed into it or dropped on it. */
export function clueIsEmpty(clue: ClueBodies): boolean {
  return 'text' in clue ? clue.text === '' : clue.dataUrl === ''
}

/* -------------------------------------------------------- validation API */

export type ValidationIssue = {
  /** Dotted path into the game file, e.g. "rounds.sequences.2.clues.1". */
  path: string
  /**
   * A message key under `issue.` (see `src/i18n`), not prose: the engine has no
   * language. Zod's own built-in messages ("Required") pass through as they
   * are, which is why the UI checks for the prefix before translating.
   */
  message: string
  /** Fills the `{placeholders}` of `message`. */
  params?: Record<string, string | number>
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
      message: 'issue.tiebreak',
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
          message: 'issue.glyphCount',
          params: { glyph, count },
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
          message: 'issue.wallDuplicate',
          params: { clue, count },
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
