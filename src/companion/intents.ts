import type { MatchAction, MatchState } from '@/engine/machine/types'
import type { DeviceMessage, RejectReason, Slot } from './protocol'
import { tileFromAlias } from './view'

/**
 * Turns a tap on a phone into either an action for the engine or an
 * explanation of why nothing happened.
 *
 * The engine already refuses a buzz from the wrong team - it just refuses it
 * *silently*, by returning the same state object. That is right for the
 * rulebook and useless for a player holding a phone, so this predicts the
 * engine's guards well enough to say why.
 *
 * It is emphatically not the authority. A 'dispatch' outcome still goes
 * through `matchReducer`, which is free to swallow it; the worst case is a tap
 * that does nothing, exactly as today.
 *
 * The duplication is real and it will drift. `__tests__/intents.test.ts` holds
 * it in place with a property test: whenever this says 'reject', the real
 * reducer must leave the state untouched, and whenever it says 'dispatch', it
 * must not.
 */

export type IntentOutcome =
  | { kind: 'dispatch'; action: MatchAction }
  | { kind: 'reject'; reason: RejectReason }
  /** Nothing to do and nothing worth saying - a stray tap between screens. */
  | { kind: 'ignore' }

const reject = (reason: RejectReason): IntentOutcome => ({ kind: 'reject', reason })

function resolveBuzz(state: MatchState, slot: Slot): IntentOutcome {
  if (state.phase === 'connections' || state.phase === 'sequences') {
    const clueSet = state.clueSet
    if (!clueSet) return reject('not-now')
    const stage = clueSet.stage

    if (stage.kind === 'buzzed') return reject('someone-buzzed')
    // The bonus is answered out loud; there is nothing to buzz for.
    if (stage.kind !== 'revealing') return reject('not-now')
    if (clueSet.activeTeam !== slot) return reject('not-your-turn')
    if (stage.revealed === 0) return reject('too-early')
    if (clueSet.secondsLeft <= 0) return reject('out-of-time')
    return { kind: 'dispatch', action: { type: 'BUZZ', team: slot } }
  }

  if (state.phase === 'missingVowels') {
    const vowels = state.vowels
    if (!vowels) return reject('not-now')
    if (vowels.stage === 'buzzed') return reject('someone-buzzed')
    if (vowels.stage !== 'playing') return reject('not-now')
    if (vowels.lockedOut.includes(slot)) return reject('locked-out')
    return { kind: 'dispatch', action: { type: 'BUZZ', team: slot } }
  }

  if (state.phase === 'tiebreak') {
    const tiebreak = state.tiebreak
    if (!tiebreak) return reject('not-now')
    if (tiebreak.stage === 'buzzed') return reject('someone-buzzed')
    if (tiebreak.stage !== 'playing') return reject('not-now')
    // A team that missed is out until the other team misses too, which puts
    // both of them back in - so this guard is temporary in a way round 4's
    // never is, and says the same thing while it lasts.
    if (tiebreak.lockedOut.includes(slot)) return reject('locked-out')
    return { kind: 'dispatch', action: { type: 'BUZZ', team: slot } }
  }

  return reject('not-now')
}

function resolveTile(state: MatchState, slot: Slot, alias: string): IntentOutcome {
  const wall = state.wall
  if (state.phase !== 'wall' || !wall) return reject('not-now')
  if (wall.team !== slot) return reject('not-your-turn')
  if (wall.stage !== 'solving' || wall.frozen) return reject('not-now')

  // The device names tiles by board position; the engine names them by group.
  // This is the only place the two vocabularies meet.
  const tileId = tileFromAlias(wall, alias)
  // A tile that is not on this wall at all is a stale tap from a device that
  // has not caught up yet. Nothing useful to say about it.
  if (tileId === null) return { kind: 'ignore' }

  const locked = new Set(wall.solved.flatMap((group) => group.tileIds))
  if (locked.has(tileId)) return { kind: 'ignore' }
  // Deselecting is always allowed; selecting a fifth is not.
  if (!wall.selected.includes(tileId) && wall.selected.length >= 4) return { kind: 'ignore' }

  return { kind: 'dispatch', action: { type: 'SELECT_TILE', tileId, team: slot } }
}

function resolveClear(state: MatchState, slot: Slot): IntentOutcome {
  const wall = state.wall
  if (state.phase !== 'wall' || !wall) return reject('not-now')
  if (wall.team !== slot) return reject('not-your-turn')
  if (wall.selected.length === 0) return { kind: 'ignore' }
  return { kind: 'dispatch', action: { type: 'CLEAR_SELECTION', team: slot } }
}

export function resolveIntent(
  state: MatchState,
  slot: Slot,
  message: DeviceMessage,
): IntentOutcome {
  switch (message.t) {
    case 'buzz':
      return resolveBuzz(state, slot)
    case 'tile':
      return resolveTile(state, slot, message.tileId)
    case 'clear':
      return resolveClear(state, slot)
    case 'hello':
      return { kind: 'ignore' }
    default:
      return { kind: 'ignore' }
  }
}
