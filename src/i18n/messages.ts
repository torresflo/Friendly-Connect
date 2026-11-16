import { companion } from './en/companion'
import { editor } from './en/editor'
import { play } from './en/play'

/**
 * English, the reference language. `fr` is typed against this object, so a key
 * added here and not translated is a type error rather than a gap in the room.
 *
 * Keys ending `_one` / `_other` are plurals: `t('x', { count })` picks the
 * variant. Placeholders are `{name}`.
 */
export const en = { ...editor, ...play, ...companion }

export type MessageKey = keyof typeof en

/** The base of every plural pair: `library.problems` for `library.problems_one`. */
export type PluralBase = {
  [K in MessageKey]: K extends `${infer Base}_one` ? Base : never
}[MessageKey]
