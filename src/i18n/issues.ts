import { type GlyphId } from '@/engine/glyphs'
import type { ValidationIssue } from '@/engine/schema'
import { t, type MessageKey } from './index'
import { glyphName } from './names'

/**
 * Validation speaks in keys because the engine has no language: `schema.ts`
 * hands over `issue.clueText` and a few parameters, and this is where they
 * turn into a sentence. See `ValidationIssue.message`.
 */
export function issueText(issue: ValidationIssue): string {
  const { message } = issue
  if (message.startsWith('issue.')) {
    const params = { ...issue.params }
    // A glyph travels as its id; the room-facing name is the UI's to choose.
    if (typeof params.glyph === 'string') params.glyph = glyphName(params.glyph as GlyphId)
    return t(message as MessageKey, params)
  }
  // Zod's own wording for an empty required value - the only built-in message
  // a half-written game realistically trips. Anything else shows as it is.
  if (message === 'Required' || /^String must contain at least 1 character/.test(message)) {
    return t('issue.required')
  }
  return message
}

const SEGMENTS = new Set([
  'connections',
  'sequences',
  'walls',
  'missingVowels',
  'tiebreak',
  'answer',
  'clues',
  'fourth',
  'category',
  'items',
  'groups',
  'connection',
  'title',
  'notes',
  'glyph',
  'kind',
  'text',
  'dataUrl',
  'caption',
  'item',
  'author',
  'language',
  'id',
  'displayOverride',
  'layoutSeed',
])

/** "rounds.connections.2.answer" -> "Connections · #3 · Answer" */
export function prettyPath(path: string): string {
  return path
    .split('.')
    .filter((part) => part !== 'rounds')
    .map((part) => {
      if (/^\d+$/.test(part)) return `#${Number(part) + 1}`
      return SEGMENTS.has(part) ? t(`path.${part}` as MessageKey) : part
    })
    .join(' · ')
}
