/**
 * Generates public/sample-game.oc.json from the shorthand below.
 *
 *   node scripts/build-sample.mjs
 *
 * The shorthand exists so the questions stay readable and editable; the
 * generator adds the ids and seeds the schema requires. Regenerating produces
 * a byte-identical file - ids are derived, not random.
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const GLYPHS = ['two-reeds', 'lion', 'twisted-flax', 'horned-viper', 'water', 'eye-of-horus']

/** [clue1, clue2, clue3, clue4, answer, hostNotes?] */
const CONNECTIONS = [
  [
    'Ceres', 'Pallas', 'Juno', 'Vesta',
    'The first four asteroids to be discovered',
    'Accept "asteroids" or "minor planets" - they need not be in order',
  ],
  ['Sole', 'Tongue', 'Heel', 'Eye', 'Parts of a shoe that are also parts of the body'],
  ['Copper', 'Silver', 'Gold', 'Roentgenium', 'Group 11 of the periodic table'],
  [
    'Excalibur', 'Sting', 'Glamdring', 'Andúril',
    'Named swords in fiction',
    'Three are Tolkien; do not accept "Tolkien swords"',
  ],
  ['Lady Day', 'Midsummer', 'Michaelmas', 'Christmas', 'The English quarter days'],
  ['Paper', 'Cotton', 'Leather', 'Fruit', 'Traditional 1st to 4th wedding anniversary gifts'],
]

/** [clue1, clue2, clue3, fourth, answer, hostNotes?] */
const SEQUENCES = [
  [
    'Mercury', 'Venus', 'Earth', 'Mars',
    'The planets in order from the Sun',
    'They must say Mars, not just "the planets"',
  ],
  ['Doh', 'Ray', 'Me', 'Fah', 'The solfège scale'],
  ['Aries', 'Taurus', 'Gemini', 'Cancer', 'The signs of the zodiac in order'],
  ['Bronze', 'Silver', 'Gold', 'Platinum', 'Music sales certifications, ascending'],
  ['1', '1', '2', '3', 'The Fibonacci sequence'],
  ['Washington', 'Adams', 'Jefferson', 'Madison', 'US Presidents in order'],
]

/** Each wall: [connection, [four clues], hostNotes?] x 4 */
const WALLS = [
  [
    ['Beatles albums', ['Revolver', 'Help!', 'Let It Be', 'Rubber Soul']],
    ['Shades of blue', ['Navy', 'Cobalt', 'Teal', 'Azure']],
    ['Types of knot', ['Bowline', 'Reef', 'Windsor', 'Clove hitch'], 'Accept "ways of tying something"'],
    ['___ Sea', ['Baltic', 'Coral', 'Caspian', 'Aegean'], 'Caspian is a lake - accept "seas" anyway'],
  ],
  [
    ['Greek letters', ['Sigma', 'Omega', 'Kappa', 'Lambda']],
    ['Chess openings', ['Sicilian', 'Caro-Kann', 'Ruy Lopez', 'English'], 'Accept "chess defences"'],
    ['Bond films', ['Skyfall', 'Goldfinger', 'Thunderball', 'Moonraker']],
    ['Card games', ['Bridge', 'Canasta', 'Cribbage', 'Rummy']],
  ],
]

/** [category, [four answers]] */
const MISSING_VOWELS = [
  ['Board games', ['SNAKES AND LADDERS', 'TRIVIAL PURSUIT', 'CLUEDO', 'BACKGAMMON']],
  ['Shakespeare plays', ['MUCH ADO ABOUT NOTHING', 'KING LEAR', 'THE TEMPEST', 'TWELFTH NIGHT']],
  ['African countries', ['MADAGASCAR', 'MOZAMBIQUE', 'BOTSWANA', 'ETHIOPIA']],
  ['Types of cloud', ['CUMULONIMBUS', 'CIRRUS', 'STRATUS', 'ALTOCUMULUS']],
]

/** The spare clue: [category, answer]. Played only if the match ends level. */
const TIEBREAK = ['Rivers of Europe', 'THE DANUBE']

/* A clue stores only its body; `kind` sits on the question above it. */
const text = (value) => ({ text: value })

const game = {
  schemaVersion: 2,
  id: 'sample-friendly-connect',
  title: 'Sample Game',
  createdAt: '2026-01-01T00:00:00.000Z',
  author: 'Bundled with the app',
  rounds: {
    connections: CONNECTIONS.map(([a, b, c, d, answer, notes], i) => ({
      id: `sample-conn-${i}`,
      glyph: GLYPHS[i],
      kind: 'text',
      clues: [text(a), text(b), text(c), text(d)],
      answer,
      ...(notes ? { notes } : {}),
    })),
    sequences: SEQUENCES.map(([a, b, c, fourth, answer, notes], i) => ({
      id: `sample-seq-${i}`,
      glyph: GLYPHS[i],
      kind: 'text',
      clues: [text(a), text(b), text(c)],
      fourth: text(fourth),
      answer,
      ...(notes ? { notes } : {}),
    })),
    walls: WALLS.map((groups, w) => ({
      id: `sample-wall-${w}`,
      groups: groups.map(([connection, clues, notes], g) => ({
        id: `sample-wall-${w}-g${g}`,
        connection,
        clues,
        ...(notes ? { notes } : {}),
      })),
      layoutSeed: 20260101 + w,
    })),
    missingVowels: MISSING_VOWELS.map(([category, answers], g) => ({
      id: `sample-mv-${g}`,
      category,
      items: answers.map((answer, i) => ({ id: `sample-mv-${g}-${i}`, answer })),
    })),
    tiebreak: {
      id: 'sample-tiebreak',
      category: TIEBREAK[0],
      item: { id: 'sample-tiebreak-clue', answer: TIEBREAK[1] },
    },
  },
}

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'sample-game.oc.json')
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, `${JSON.stringify(game, null, 2)}\n`, 'utf8')
console.log(`Wrote ${out}`)
