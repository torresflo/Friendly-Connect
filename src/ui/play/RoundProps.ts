import type { MatchState } from '@/engine/machine/types'
import type { useSound } from '../hooks/useSound'

/**
 * What a board needs, and all it needs.
 *
 * There is no `dispatch` here, and that absence is the whole design: these
 * components run in the player window, which holds a `MatchState` it was handed
 * and has no reducer to send anything to. A board that cannot dispatch cannot
 * accidentally become interactive, so there is no `readOnly` flag to forget.
 *
 * `sound` is here because the player window is the one with the speakers - each
 * board still owns its own music and cues, exactly as documented in CLAUDE.md.
 */
export type RoundProps = {
  state: MatchState
  sound: ReturnType<typeof useSound>
  /** The hieroglyph the host is hovering on a picker, mirrored on the room's screen. */
  hover?: string | null
}
