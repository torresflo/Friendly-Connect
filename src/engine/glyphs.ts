/**
 * The six Egyptian hieroglyphs teams pick from in rounds 1 and 2.
 * Order here is the order they appear on the board and the order of the
 * number keys 1-6 in play mode.
 */
export const GLYPH_IDS = [
  'two-reeds',
  'lion',
  'twisted-flax',
  'horned-viper',
  'water',
  'eye-of-horus',
] as const

export type GlyphId = (typeof GLYPH_IDS)[number]

export const GLYPH_LABELS: Record<GlyphId, string> = {
  'two-reeds': 'Two Reeds',
  lion: 'Lion',
  'twisted-flax': 'Twisted Flax',
  'horned-viper': 'Horned Viper',
  water: 'Water',
  'eye-of-horus': 'Eye of Horus',
}

export function glyphLabel(id: GlyphId): string {
  return GLYPH_LABELS[id]
}

/** Index of a glyph on the board, 0-5. Drives the 1-6 hotkeys. */
export function glyphIndex(id: GlyphId): number {
  return GLYPH_IDS.indexOf(id)
}

/**
 * Round 3's two walls, in file order: the first wall is the Lion, the second
 * the Water. A team picks one and the other team plays whichever is left.
 */
export const WALL_GLYPHS: readonly GlyphId[] = ['lion', 'water']

/** Which of the two walls a glyph stands for, or -1 if it stands for neither. */
export function wallIndexForGlyph(id: GlyphId): number {
  return WALL_GLYPHS.indexOf(id)
}
