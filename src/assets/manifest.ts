import { GLYPH_IDS, type GlyphId } from '@/engine/glyphs'
import { CLUE_SET_SECONDS } from '@/engine/scoring'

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

const IMAGE_DIR = '/assets/images'

/**
 * The face every audio clue wears on the board.
 *
 * A music clue is a thing to listen to, so there is nothing about it worth
 * drawing and no reason for one to look different from the next: all sixteen
 * of them show this one picture, and what tells them apart is what the room
 * can hear. Like every other asset it is optional - `ClueCard` falls back to a
 * plain note if the file is not there.
 */
export const AUDIO_CLUE_IMAGE = `${IMAGE_DIR}/audio-clue.svg`

export const glyphImage: Record<GlyphId, string> = Object.fromEntries(
  GLYPH_IDS.map((id) => [id, `${GLYPH_DIR}/${id}${GLYPH_EXT}`]),
) as Record<GlyphId, string>

/** Short one-shot cues. Every one of them restarts from zero on each play. */
export const SOUND_IDS = [
  /* rounds 1 & 2 */
  'clue',
  'clues-complete',
  /* the question just picked is music - a heads-up, before the first clue */
  'music-question',
  /* round 3 */
  'wall-select',
  'wall-correct',
  'wall-wrong',
  'wall-solved',
  'wall-timer-end',
  /* round 4 - its own clue and buzzer, not the ones rounds 1 and 2 use */
  'vowels-clue',
  'vowels-buzzer',
  'vowels-timer-end',
  /* sudden death - the end of a round no clock ever ends */
  'tiebreak-end',
  /* shared */
  'buzzer',
] as const

export type SoundId = (typeof SOUND_IDS)[number]

export const soundFile: Record<SoundId, string> = Object.fromEntries(
  SOUND_IDS.map((id) => [id, `${AUDIO_DIR}/${id}${AUDIO_EXT}`]),
) as Record<SoundId, string>

const MUSIC_PREFIX = 'music'

/**
 * The music a round plays is chosen by its clock, not by which round it is:
 * a 45-second question and a 45-second wall both ask for `music45.mp3`.
 *
 * That is what lets the host change a round's timer in Setup and still have
 * music that runs out with it - drop in a track of the new length under the
 * new name and it plays. Rounds share the naming, so one file can serve
 * several of them, and a length with no file is simply silent.
 */
export function musicFile(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds))
  return `${AUDIO_DIR}/${MUSIC_PREFIX}${whole}${AUDIO_EXT}`
}

/**
 * The one track not named by a clock, because sudden death has no clock to name
 * it by. It plays under a clue that lasts exactly as long as it takes a team to
 * buzz, so it is asked for on a loop rather than being cut to a length, and what
 * ends it is the verdict.
 */
export const TIEBREAK_MUSIC = `${AUDIO_DIR}/tiebreak${AUDIO_EXT}`

/**
 * What the host's sound test plays: the music rounds 1 and 2 open with, so the
 * volume is set against what the room is about to hear. It asks for the default
 * clock rather than the one in Setup, because a retimed clock may have no track
 * and a silent sound test would look like broken speakers.
 */
export const SOUND_TEST_MUSIC = musicFile(CLUE_SET_SECONDS)
