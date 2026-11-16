import type { GlyphId } from '@/engine/glyphs'
import { maxClues } from '@/engine/scoring'
import { t, type MessageKey } from './index'

/**
 * A hieroglyph's name on screen. The engine keeps English labels as its own
 * default; everything the user reads goes through here instead.
 */
export function glyphName(id: GlyphId): string {
  return t(`glyph.${id}` as MessageKey)
}

/**
 * A round's name. The engine decides *which* round (and `RoundId` /
 * `MatchPhase` are its vocabulary); what the room reads is the UI's.
 * `tiebreak` is a phase, not a `RoundId`, and still has a title.
 */
export function roundTitle(round: 'connections' | 'sequences' | 'wall' | 'missingVowels' | 'tiebreak'): string {
  return t(`round.${round}.title` as MessageKey)
}

/**
 * The two sentences that go up in front of a round - the host's script for
 * explaining the rules, addressed to the room. There is deliberately none for
 * sudden death: to the room that is round 4 continuing.
 *
 * The count of clues is read from `scoring.ts`, so a round given a fifth clue
 * explains itself correctly without anyone remembering that these strings
 * exist. Sixteen tiles in four groups is the wall's shape and not a knob.
 */
export function roundIntro(round: 'connections' | 'sequences' | 'wall' | 'missingVowels'): string {
  return t(`round.${round}.intro` as MessageKey, round === 'connections' ? { n: maxClues('connections') } : undefined)
}
