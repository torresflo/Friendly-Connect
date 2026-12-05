/**
 * Every point value in the game lives here. Changing a rule means changing a
 * constant in this file and updating scoring.test.ts - nothing else should
 * hard-code a number of points.
 */

/** Points for a Connections answer, indexed by how many clues were revealed. */
export const CONNECTIONS_POINTS = [5, 3, 2, 1] as const

/** Sequences shows at most three clues, so there is no 1-point tier. */
export const SEQUENCES_POINTS = [5, 3, 2] as const

/** A question the active team fails is worth this much to the opposition. */
export const BONUS_POINTS = 1

/** Seconds on the clock once the first clue of a question is revealed. */
export const CLUE_SET_SECONDS = 45

/** Seconds to resolve a wall. */
export const WALL_SECONDS = 180

/** Wrong attempts allowed once two groups are solved. Before that, unlimited. */
export const WALL_LIVES = 3
export const WALL_LIVES_START_AFTER_GROUPS = 2

/** Extra points for solving the wall and naming every connection. */
export const WALL_PERFECT_BONUS = 2

/** Default clock for the whole Missing Vowels round. */
export const MISSING_VOWELS_SECONDS = 180
export const MISSING_VOWELS_CORRECT = 1
export const MISSING_VOWELS_INCORRECT = -1
/**
 * How long a clue may sit unanswered before the host's count of it turns red:
 * a nudge to skip it, not a rule. Nothing happens when it is reached.
 */
export const MISSING_VOWELS_CLUE_WARN_SECONDS = 15

/**
 * Sudden death, scored exactly as round 4 is: a point on, a point off. Either
 * verdict settles a level match on its own - the point puts the team that
 * buzzed one ahead, the penalty puts them one behind - so the spare clue is
 * decided by the first team to touch it, right or wrong.
 */
export const TIEBREAK_CORRECT = 1
export const TIEBREAK_INCORRECT = -1

/**
 * Points for answering after `revealed` clues have been shown.
 * `revealed` is 1-based: 1 clue shown = the full 5 points.
 * Returns 0 for out-of-range input so a miscount can never award points.
 */
export function cluePoints(round: 'connections' | 'sequences', revealed: number): number {
  const table = round === 'connections' ? CONNECTIONS_POINTS : SEQUENCES_POINTS
  if (revealed < 1 || revealed > table.length) return 0
  return table[revealed - 1] as number
}

/** How many clues a round puts on the board before the answer is due. */
export function maxClues(round: 'connections' | 'sequences'): number {
  return round === 'connections' ? 4 : 3
}

/**
 * Cards the board carries once the answer is up. Sequences shows one more than
 * it ever revealed - the fourth the team had to name - so this is the count
 * everything that walks a finished board goes by, rather than `maxClues`.
 */
export function answerCards(round: 'connections' | 'sequences'): number {
  return maxClues(round) + (round === 'sequences' ? 1 : 0)
}

export type WallOutcome = {
  /** Groups the team resolved, 0-4. */
  groupsSolved: number
  /** Connections they then named correctly, 0-4. */
  connectionsNamed: number
}

/**
 * Wall scoring: a point per group resolved, a point per connection named, and
 * two more only if both are perfect. Maximum 10.
 */
export function wallScore({ groupsSolved, connectionsNamed }: WallOutcome): number {
  const groups = clamp(groupsSolved, 0, 4)
  const named = clamp(connectionsNamed, 0, 4)
  const perfect = groups === 4 && named === 4
  return groups + named + (perfect ? WALL_PERFECT_BONUS : 0)
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

/** True once wrong attempts start costing a life. */
export function wallLivesActive(groupsSolved: number): boolean {
  return groupsSolved >= WALL_LIVES_START_AFTER_GROUPS
}
