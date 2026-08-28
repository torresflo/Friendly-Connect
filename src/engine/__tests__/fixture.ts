import { GLYPH_IDS } from '../glyphs'
import type { GameFile, MissingVowelsGroup, Wall } from '../schema'

/**
 * A minimal but schema-valid game, built programmatically so tests state only
 * what they care about. Clue text is deliberately boring - the rules are what
 * is under test, not the questions.
 */

/*
 * Bodies, not clues: rounds 1 and 2 store the kind once, up on the question,
 * so a clue is only what it says. Every fixture question is a text one.
 */
type TextClue = { text: string }

function textClues(prefix: string, count: 3): [TextClue, TextClue, TextClue]
function textClues(prefix: string, count: 4): [TextClue, TextClue, TextClue, TextClue]
function textClues(prefix: string, count: number): TextClue[] {
  return Array.from({ length: count }, (_, i) => ({ text: `${prefix} ${i + 1}` }))
}

function makeWall(id: string): Wall {
  return {
    id,
    groups: [
      {
        id: `${id}-g0`,
        connection: 'Group zero',
        clues: [`${id}-A1`, `${id}-A2`, `${id}-A3`, `${id}-A4`],
        notes: `${id} note zero`,
      },
      {
        id: `${id}-g1`,
        connection: 'Group one',
        clues: [`${id}-B1`, `${id}-B2`, `${id}-B3`, `${id}-B4`],
        notes: `${id} note one`,
      },
      {
        id: `${id}-g2`,
        connection: 'Group two',
        clues: [`${id}-C1`, `${id}-C2`, `${id}-C3`, `${id}-C4`],
        notes: `${id} note two`,
      },
      {
        id: `${id}-g3`,
        connection: 'Group three',
        clues: [`${id}-D1`, `${id}-D2`, `${id}-D3`, `${id}-D4`],
        notes: `${id} note three`,
      },
    ],
    layoutSeed: 1234,
  }
}

/**
 * One Missing Vowels category. Exported because four is only the minimum, so a
 * test that wants a longer round builds its fifth here.
 */
export function makeVowelsGroup(index: number): MissingVowelsGroup {
  return {
    id: `mv-${index}`,
    category: `Category ${index}`,
    items: Array.from({ length: 4 }, (_, i) => ({
      id: `mv-${index}-${i}`,
      answer: `ANSWER ${index}${i}`,
    })) as MissingVowelsGroup['items'],
  }
}

export function makeGame(): GameFile {
  return {
    schemaVersion: 2,
    id: 'test-game',
    title: 'Test Game',
    createdAt: '2026-01-01T00:00:00.000Z',
    rounds: {
      connections: GLYPH_IDS.map((glyph, index) => ({
        id: `conn-${index}`,
        glyph,
        kind: 'text' as const,
        clues: textClues(`C${index}`, 4),
        answer: `Connection ${index}`,
        notes: `Connection note ${index}`,
      })),
      sequences: GLYPH_IDS.map((glyph, index) => ({
        id: `seq-${index}`,
        glyph,
        kind: 'text' as const,
        clues: textClues(`S${index}`, 3),
        fourth: { text: `S${index} 4` },
        answer: `Sequence ${index}`,
        notes: `Sequence note ${index}`,
      })),
      walls: [makeWall('wall0'), makeWall('wall1')],
      missingVowels: Array.from({ length: 4 }, (_, g) => makeVowelsGroup(g)),
      // The spare clue. A test that wants a game with none deletes it.
      tiebreak: {
        id: 'tb',
        category: 'Tiebreak category',
        item: { id: 'tb-item', answer: 'TIEBREAK ANSWER' },
      },
    },
  }
}

/** Tile ids of one group of the given wall, as the wall machine names them. */
export function groupTileIds(game: GameFile, wallIndex: 0 | 1, groupIndex: number): string[] {
  const group = game.rounds.walls[wallIndex].groups[groupIndex]
  if (!group) throw new Error(`No group ${groupIndex} in wall ${wallIndex}`)
  return group.clues.map((_, i) => `${group.id}:${i}`)
}
