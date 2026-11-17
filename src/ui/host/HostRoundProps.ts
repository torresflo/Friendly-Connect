import type { MatchAction, MatchState } from '@/engine/machine/types'

/**
 * What a host panel needs.
 *
 * The mirror image of `ui/play/RoundProps`: `dispatch` and no `sound`. Every
 * interaction in the match happens through one of these (or through a team's
 * phone), and the host window plays nothing - the speakers are in the room,
 * pointed at by the player window.
 */
export type HostRoundProps = {
  state: MatchState
  dispatch: (action: MatchAction) => void
  /** Reports the hieroglyph under the pointer on a picker, for the room's screen. */
  onHover?: (glyph: string | null) => void
}
