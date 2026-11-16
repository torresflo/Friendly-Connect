import type { MessageKey } from '../messages'
import { companion } from './companion'
import { editor } from './editor'
import { play } from './play'

/**
 * French. Typed as a full `Record<MessageKey, string>`: a missing translation
 * fails the typecheck, and `__tests__/i18n.test.ts` catches the opposite (a
 * French key English does not have, which the type cannot see through spreads).
 */
export const fr: Record<MessageKey, string> = { ...editor, ...play, ...companion }
