import { describe, expect, it } from 'vitest'
import {
  chunkSizes,
  deriveDisplay,
  missingVowelsDisplay,
  originalBoundaries,
  respace,
  stripVowels,
} from '../vowels'
import { makeRng } from '../rng'

describe('stripVowels', () => {
  it('removes vowels, spaces and punctuation', () => {
    expect(stripVowels('SNAKES AND LADDERS')).toBe('SNKSNDLDDRS')
    expect(stripVowels("Don't Stop Believin'")).toBe('DNTSTPBLVN')
  })

  it('keeps Y and digits', () => {
    expect(stripVowels('MYSTERY 99')).toBe('MYSTRY99')
  })

  it('keeps Y in English, and in files that predate game languages', () => {
    expect(stripVowels('MYSTERY', 'en')).toBe('MYSTRY')
    expect(stripVowels('MYSTERY')).toBe(stripVowels('MYSTERY', 'en'))
  })

  it('removes Y in French, where it is a vowel', () => {
    expect(stripVowels('LE PAYS DES MERVEILLES', 'fr')).toBe('LPSDSMRVLLS')
    expect(stripVowels('Ÿ', 'fr')).toBe('')
  })

  it('treats the French ligatures as two vowels, not a word break', () => {
    expect(stripVowels('SŒUR', 'fr')).toBe('SR')
    expect(stripVowels('ÆTHER', 'en')).toBe('THR')
    expect(originalBoundaries('SŒUR', 'fr').size).toBe(0)
  })

  it('treats accented vowels as vowels', () => {
    expect(stripVowels('CRÈME BRÛLÉE')).toBe('CRMBRL')
  })

  it('is case insensitive', () => {
    expect(stripVowels('only connect')).toBe(stripVowels('ONLY CONNECT'))
  })
})

describe('originalBoundaries', () => {
  it('reports word breaks as offsets into the stripped string', () => {
    // SNAKES -> SNKS (4), AND -> ND (2), LADDERS -> LDDRS
    expect([...originalBoundaries('SNAKES AND LADDERS')].sort((a, b) => a - b)).toEqual([4, 6])
  })

  it('ignores a leading word that strips to nothing', () => {
    // "A" contributes no consonants, so there is no boundary at 0.
    expect(originalBoundaries('A TEAM').has(0)).toBe(false)
  })
})

describe('chunkSizes', () => {
  it('covers exactly the requested number of letters', () => {
    for (let total = 1; total <= 40; total++) {
      const sizes = chunkSizes(total, makeRng(total))
      expect(sizes.reduce((a, b) => a + b, 0)).toBe(total)
    }
  })

  it('never strands a single letter at the end of a long string', () => {
    for (let total = 5; total <= 40; total++) {
      for (let seed = 0; seed < 20; seed++) {
        const sizes = chunkSizes(total, makeRng(seed))
        expect(sizes[sizes.length - 1]).toBeGreaterThan(1)
      }
    }
  })
})

describe('respace', () => {
  it('preserves every letter in order', () => {
    const letters = stripVowels('SNAKES AND LADDERS')
    expect(respace(letters, 42).replace(/ /g, '')).toBe(letters)
  })

  it('is stable for a given seed', () => {
    const letters = stripVowels('THE ARCHERS')
    expect(respace(letters, 7)).toBe(respace(letters, 7))
  })

  it('avoids reproducing the real word boundaries', () => {
    const answer = 'SNAKES AND LADDERS'
    const avoid = originalBoundaries(answer)
    const result = respace(stripVowels(answer), 1, avoid)

    const produced = new Set<number>()
    let at = 0
    for (const part of result.split(' ').slice(0, -1)) {
      at += part.length
      produced.add(at)
    }
    const identical =
      produced.size === avoid.size && [...produced].every((value) => avoid.has(value))
    expect(identical).toBe(false)
  })

  it('handles the empty string', () => {
    expect(respace('', 1)).toBe('')
  })
})

describe('deriveDisplay / missingVowelsDisplay', () => {
  it('round-trips: the display holds the same consonants as the answer', () => {
    const answers = [
      'SNAKES AND LADDERS',
      'ONLY CONNECT',
      'THE HITCHHIKER GUIDE TO THE GALAXY',
      'X',
      'QI',
    ]
    for (const answer of answers) {
      const display = deriveDisplay(answer, 3)
      expect(display.replace(/ /g, '')).toBe(stripVowels(answer))
    }
  })

  it('strips by the game language it is given', () => {
    const item = { id: 'y', answer: 'YOYO' }
    expect(missingVowelsDisplay(item, 'en')).toBe('YY')
    expect(missingVowelsDisplay(item, 'fr')).toBe('')
    expect(missingVowelsDisplay(item, undefined)).toBe(missingVowelsDisplay(item, 'en'))
  })

  it('honours a display override verbatim', () => {
    const item = { id: 'a', answer: 'ONLY CONNECT', displayOverride: 'NL YC NNC T' }
    expect(missingVowelsDisplay(item, undefined)).toBe('NL YC NNC T')
  })

  it('falls back to the derived value when the override is blank', () => {
    const item = { id: 'a', answer: 'ONLY CONNECT', displayOverride: '   ' }
    expect(missingVowelsDisplay(item, undefined)).toBe(deriveDisplay('ONLY CONNECT', expectedSeed('a')))
  })

  it('derives the same display for the same item id across calls', () => {
    const item = { id: 'stable-id', answer: 'BLACKADDER' }
    expect(missingVowelsDisplay(item, undefined)).toBe(missingVowelsDisplay(item, undefined))
  })
})

// Mirrors hashSeed so the test does not depend on the exact hash implementation
// beyond it being a pure function of the id.
function expectedSeed(id: string): number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}
