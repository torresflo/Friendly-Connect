import { hashSeed, makeRng } from './rng'
import type { GameLanguage, MissingVowelsItem } from './schema'

/**
 * Missing Vowels: an answer has its vowels removed and the remaining letters
 * are re-grouped so the spacing no longer matches the real words.
 *
 *   "SNAKES AND LADDERS" -> "SNKSNDLDDRS" -> "SNK SNDL DDRS"
 *
 * The displayed string is always derived, never stored, so editing an answer
 * can never leave a stale puzzle behind. The seed comes from the item id, so
 * the same item respaces identically on every render and every machine.
 */

/**
 * What counts as a vowel depends on the language the answers are written in,
 * not on the interface: English keeps Y on the board, as on the show, while
 * French counts it among its six vowels and strips it with the rest.
 */
const VOWELS: Record<GameLanguage, ReadonlySet<string>> = {
  en: new Set(['A', 'E', 'I', 'O', 'U']),
  fr: new Set(['A', 'E', 'I', 'O', 'U', 'Y']),
}

/** Files written before games had a language are English. */
function vowelsOf(language: GameLanguage | undefined): ReadonlySet<string> {
  return VOWELS[language ?? 'en']
}

/**
 * Uppercase, drop diacritics so "É" is recognised as a vowel, and spell out
 * the ligatures NFD leaves whole, so "SŒUR" reads as one word with two vowels
 * in it rather than two words either side of a stray symbol.
 */
function normalize(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/Œ/g, 'OE')
    .replace(/Æ/g, 'AE')
}

/**
 * The consonants (and digits) of an answer, in order, with everything else -
 * vowels, spaces, punctuation - removed. Which letters are vowels is the
 * game's language's call (see `VOWELS`).
 */
export function stripVowels(answer: string, language?: GameLanguage): string {
  const vowels = vowelsOf(language)
  const out: string[] = []
  for (const ch of normalize(answer)) {
    if (!/[A-Z0-9]/.test(ch)) continue
    if (vowels.has(ch)) continue
    out.push(ch)
  }
  return out.join('')
}

/**
 * Where the real word boundaries land once the vowels are gone, as offsets
 * into the stripped string. The respacer avoids reproducing these exactly -
 * matching the real words would give the answer away.
 */
export function originalBoundaries(answer: string, language?: GameLanguage): Set<number> {
  const vowels = vowelsOf(language)
  const boundaries = new Set<number>()
  let count = 0
  let pendingBoundary = false
  for (const ch of normalize(answer)) {
    if (!/[A-Z0-9]/.test(ch)) {
      if (count > 0) pendingBoundary = true
      continue
    }
    if (pendingBoundary) {
      boundaries.add(count)
      pendingBoundary = false
    }
    if (!vowels.has(ch)) count++
  }
  boundaries.delete(0)
  return boundaries
}

/**
 * Chunk lengths covering `total` letters, each 2-4 where possible, never
 * leaving an orphan single letter at the end.
 */
export function chunkSizes(total: number, rng: () => number): number[] {
  const sizes: number[] = []
  let remaining = total
  while (remaining > 0) {
    if (remaining <= 4) {
      sizes.push(remaining)
      break
    }
    let size = 2 + Math.floor(rng() * 3)
    // Never strand a lone letter: grow the chunk, or shrink it if we can't.
    if (remaining - size === 1) size = size < 4 ? size + 1 : size - 1
    sizes.push(size)
    remaining -= size
  }
  return sizes
}

function boundariesOf(sizes: number[]): Set<number> {
  const set = new Set<number>()
  let at = 0
  for (let i = 0; i < sizes.length - 1; i++) {
    at += sizes[i] as number
    set.add(at)
  }
  return set
}

function sameBoundaries(a: Set<number>, b: Set<number>): boolean {
  if (a.size !== b.size) return false
  for (const value of a) if (!b.has(value)) return false
  return true
}

/**
 * Split the stripped letters into space-separated chunks. Deterministic for a
 * given seed; retries a few seeds if the split happens to land exactly on the
 * real word boundaries.
 */
export function respace(letters: string, seed: number, avoid?: Set<number>): string {
  if (letters.length === 0) return ''

  let sizes: number[] = []
  for (let attempt = 0; attempt < 8; attempt++) {
    sizes = chunkSizes(letters.length, makeRng(seed + attempt))
    if (!avoid || avoid.size === 0) break
    if (!sameBoundaries(boundariesOf(sizes), avoid)) break
  }

  const parts: string[] = []
  let at = 0
  for (const size of sizes) {
    parts.push(letters.slice(at, at + size))
    at += size
  }
  return parts.join(' ')
}

/** The full derivation, from an answer to what goes on the board. */
export function deriveDisplay(answer: string, seed: number, language?: GameLanguage): string {
  return respace(stripVowels(answer, language), seed, originalBoundaries(answer, language))
}

/**
 * What a Missing Vowels item shows on the board. Honours displayOverride.
 *
 * `language` is the game's (`game.language`) and deliberately not optional:
 * every board has to be asked which game it belongs to, or the host, the
 * player screen and the editor could strip the same answer differently.
 */
export function missingVowelsDisplay(
  item: MissingVowelsItem,
  language: GameLanguage | undefined,
): string {
  const override = item.displayOverride?.trim()
  if (override) return override
  return deriveDisplay(item.answer, hashSeed(item.id), language)
}
