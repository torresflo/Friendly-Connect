import { GLYPH_IDS, type GlyphId } from '@/engine/glyphs'

/**
 * The only place asset file paths appear. Files live in public/assets and are
 * supplied by hand - nothing here generates them. Change an extension or a
 * folder once, here, and the whole app follows.
 *
 * Every asset is optional at runtime: a missing glyph image falls back to the
 * hieroglyph's name, and a missing sound is a silent no-op. Development never
 * blocks on the files being present.
 */

const GLYPH_DIR = '/assets/glyphs'
const GLYPH_EXT = '.png'

const AUDIO_DIR = '/assets/audio'
const AUDIO_EXT = '.mp3'

export const glyphImage: Record<GlyphId, string> = Object.fromEntries(
  GLYPH_IDS.map((id) => [id, `${GLYPH_DIR}/${id}${GLYPH_EXT}`]),
) as Record<GlyphId, string>

export const SOUND_IDS = [
  'connections',
  'sequences',
  'wall',
  'missing-vowels',
  'buzzer',
  'timer-end',
] as const

export type SoundId = (typeof SOUND_IDS)[number]

export const soundFile: Record<SoundId, string> = Object.fromEntries(
  SOUND_IDS.map((id) => [id, `${AUDIO_DIR}/${id}${AUDIO_EXT}`]),
) as Record<SoundId, string>

/** The theme that plays when each round opens. */
export const ROUND_THEME = {
  connections: 'connections',
  sequences: 'sequences',
  wall: 'wall',
  missingVowels: 'missing-vowels',
} as const satisfies Record<string, SoundId>
