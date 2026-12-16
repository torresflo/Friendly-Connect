import { getLang, t, type Lang } from '@/i18n'
import { roundTitle } from '@/i18n/names'
import { livesLeft, looseTiles } from '@/engine/machine/wall'
import type {
  ClueSetState,
  MatchPhase,
  MatchState,
  TiebreakState,
  VowelsState,
  WallRoundState,
  WallStage,
} from '@/engine/machine/types'
import type { Slot } from './protocol'

/**
 * What a team's device is allowed to see.
 *
 * This is the spoiler boundary. `MatchState` embeds the whole `GameFile` -
 * every answer, every wall connection - so the raw state must never cross the
 * wire. Everything here is built from `teams`, `settings`, `phase` and the
 * three round states; `deviceView` never reads `state.game` at all.
 *
 * It lives here rather than in `src/engine/` deliberately. The engine is the
 * rulebook, and what a phone may see is not a rule of Friendly Connect - the match
 * plays identically with no devices attached. The one thing that *is* a rule,
 * "only the team whose wall it is may touch it", lives in `machine/wall.ts`.
 */

export type DeviceTile = {
  /**
   * The tile's position in the shuffled board, as a string - NOT the engine's
   * tile id.
   *
   * The engine names a tile `${groupId}:${n}`, so shipping that id would hand
   * a phone the whole wall: four taps of the prefix and the puzzle is over.
   * The board position gives away nothing the team cannot already see, is
   * stable for the round (`wall.tiles` is built once and never reordered), and
   * `intents.ts` maps it back on the way in.
   */
  id: string
  text: string
  /**
   * 1-4 for a tile locked into a resolved row, in the order the team got them;
   * null while the tile is still loose. Never a groupId - that is the answer
   * key, and this type has nowhere to put it.
   */
  row: number | null
}

export type DeviceWallView = {
  /** This device's team owns this wall. The other team's device may only watch. */
  yours: boolean
  stage: WallStage
  /** Locked rows first in resolution order, then the loose tiles in board order. */
  tiles: DeviceTile[]
  selected: string[]
  /** Lives left, or null while wrong attempts are still free. */
  lives: number | null
  /** A counter. Any change means a wrong attempt: shake and vibrate. */
  shakeToken: number
  frozen: boolean
  /** The host has paused the match: nothing can be tapped until it resumes. */
  paused: boolean
  solvedCount: number
  secondsLeft: number
  running: boolean
  totalSeconds: number
}

export type DeviceBuzzerView = {
  /** A buzz pressed right now would be accepted. Drives the button's live state. */
  armed: boolean
  /** Who holds the buzz, if anyone. */
  buzzedBy: Slot | null
  /** Round 4 only: this team already missed this clue and may not buzz again. */
  lockedOut: boolean
  /** Why the button is dead, when it is. Shown on the button's face. */
  reason: string | null
  secondsLeft: number
  running: boolean
  totalSeconds: number
}

export type DeviceScreen = 'idle' | 'buzzer' | 'wall' | 'spectate'

export type DeviceView = {
  /**
   * The host's interface language. Every sentence in this view is already
   * written in it; the phone needs the code only for its own fixed labels.
   */
  lang: Lang
  slot: Slot
  teamName: string
  otherTeamName: string
  scores: [number, number]
  phase: MatchPhase
  roundTitle: string
  /** Drives the wake lock. See `deviceView` for the per-round definition. */
  yourTurn: boolean
  screen: DeviceScreen
  buzzer: DeviceBuzzerView | null
  wall: DeviceWallView | null
}

/* ------------------------------------------------------------ building it */

const other = (slot: Slot): Slot => (slot === 0 ? 1 : 0)

/**
 * Rounds 1 and 2. The question belongs to `activeTeam` - except during the
 * bonus, where the opposition is the one on the hook.
 */
function clueSetBuzzer(clueSet: ClueSetState, slot: Slot, total: number): DeviceBuzzerView {
  const stage = clueSet.stage
  const base = {
    buzzedBy: stage.kind === 'buzzed' ? (stage.team as Slot) : null,
    lockedOut: false,
    secondsLeft: clueSet.secondsLeft,
    running: clueSet.running,
    totalSeconds: total,
  }

  if (stage.kind === 'buzzed') {
    return {
      ...base,
      armed: false,
      reason: stage.team === slot ? t('device.youBuzzed') : t('device.theyBuzzed'),
    }
  }
  if (stage.kind === 'bonus') {
    // There is no bonus buzz - the opposition simply answers out loud.
    return {
      ...base,
      armed: false,
      reason: clueSet.activeTeam === slot ? t('device.theirBonus') : t('device.bonusAloud'),
    }
  }
  if (stage.kind !== 'revealing') {
    return { ...base, armed: false, reason: null }
  }
  if (clueSet.activeTeam !== slot) {
    return { ...base, armed: false, reason: t('device.reject.notYourTurn') }
  }
  if (stage.revealed === 0) {
    return { ...base, armed: false, reason: t('device.reject.tooEarly') }
  }
  if (clueSet.secondsLeft <= 0) {
    return { ...base, armed: false, reason: t('device.reject.outOfTime') }
  }
  return { ...base, armed: true, reason: null }
}

/** A pause shuts the buzzer whatever the round says, and is the reason given. */
function heldBuzzer(state: MatchState, buzzer: DeviceBuzzerView): DeviceBuzzerView {
  if (!state.paused) return buzzer
  return { ...buzzer, armed: false, running: false, reason: t('device.reject.paused') }
}

/** Round 4. Either team may buzz, until one of them does. */
function vowelsBuzzer(vowels: VowelsState, slot: Slot, total: number): DeviceBuzzerView {
  const lockedOut = vowels.lockedOut.includes(slot)
  const base = {
    buzzedBy: vowels.buzzed as Slot | null,
    lockedOut,
    secondsLeft: vowels.secondsLeft,
    running: vowels.running,
    totalSeconds: total,
  }

  if (vowels.stage === 'buzzed') {
    // Nobody buzzed for a pass - the other team simply missed it.
    const passed = vowels.lockedOut.length > 0
    const yours = vowels.buzzed === slot
    const reason = passed
      ? yours
        ? t('device.overToYou')
        : t('device.passedToThem')
      : yours
        ? t('device.youBuzzed')
        : t('device.theyBuzzed')
    return { ...base, armed: false, reason }
  }
  if (vowels.stage !== 'playing') {
    return { ...base, armed: false, reason: null }
  }
  if (lockedOut) {
    return { ...base, armed: false, reason: t('device.reject.lockedOut') }
  }
  return { ...base, armed: true, reason: null }
}

/**
 * Sudden death. The same buzzer, with no clock behind it - `totalSeconds` of 0
 * is what tells the phone to draw none, because this round cannot run out.
 */
function tiebreakBuzzer(tiebreak: TiebreakState, slot: Slot): DeviceBuzzerView {
  const base = {
    buzzedBy: tiebreak.buzzed as Slot | null,
    // Never out: one buzz ends the match, so there is no second one to refuse.
    lockedOut: false,
    secondsLeft: 0,
    running: false,
    totalSeconds: 0,
  }

  if (tiebreak.stage === 'buzzed') {
    const yours = tiebreak.buzzed === slot
    return { ...base, armed: false, reason: yours ? t('device.youBuzzed') : t('device.theyBuzzed') }
  }
  if (tiebreak.stage !== 'playing') {
    return { ...base, armed: false, reason: null }
  }
  return { ...base, armed: true, reason: null }
}

/**
 * The device's name for a tile: its position in the shuffled board.
 *
 * Exported so `intents.ts` reverses exactly this and the two can never drift
 * apart into a wall that accepts taps for the wrong tiles.
 */
export function tileAlias(wall: WallRoundState, tileId: string): string | null {
  const index = wall.tiles.findIndex((tile) => tile.id === tileId)
  return index === -1 ? null : String(index)
}

export function tileFromAlias(wall: WallRoundState, alias: string): string | null {
  // Tested against the string, not against Number(): `Number('')` is 0, which
  // would quietly turn an empty alias into a tap on the first tile.
  if (!/^\d+$/.test(alias)) return null
  return wall.tiles[Number(alias)]?.id ?? null
}

function wallView(
  wall: WallRoundState,
  slot: Slot,
  total: number,
  paused: boolean,
): DeviceWallView {
  // Locked rows first, in the order the team resolved them, then the loose
  // tiles in board order. `row` carries the colour; the groupId - the answer
  // key - is absent from the type AND from the ids, which encode it.
  const byId = new Map(wall.tiles.map((tile) => [tile.id, tile.text]))
  const alias = (id: string) => tileAlias(wall, id) ?? ''

  const locked: DeviceTile[] = wall.solved.flatMap((group, index) =>
    group.tileIds.map((id) => ({ id: alias(id), text: byId.get(id) ?? '', row: index + 1 })),
  )
  const loose: DeviceTile[] = looseTiles(wall).map((tile) => ({
    id: alias(tile.id),
    text: tile.text,
    row: null,
  }))

  return {
    yours: wall.team === slot,
    stage: wall.stage,
    tiles: [...locked, ...loose],
    selected: wall.selected.map(alias),
    lives: livesLeft(wall),
    shakeToken: wall.shakeToken,
    frozen: wall.frozen,
    paused,
    solvedCount: wall.solved.length,
    secondsLeft: wall.secondsLeft,
    running: wall.running && !paused,
    totalSeconds: total,
  }
}

/**
 * What this team's device may see right now.
 *
 * Note what is absent: `state.game` is never read. No clue text, no answers, no
 * wall connections, no Missing Vowels board. The phone is a buzzer and a tile
 * grid, not a second screen - which is both the safest design and the simplest.
 */
export function deviceView(state: MatchState, slot: Slot): DeviceView {
  const { teams, settings, phase } = state
  const teamName = teams[slot]?.name ?? ''
  const otherTeamName = teams[other(slot)]?.name ?? ''
  // A title card names the round it is introducing, so a phone says what the
  // room is reading rather than "Coming up" - it is a header, not a headline.
  const title =
    phase === 'setup'
      ? t('title.setup')
      : phase === 'final'
        ? t('title.final')
        : phase === 'intro'
          ? state.intro
            ? roundTitle(state.intro.round)
            : t('title.comingUp')
          : roundTitle(phase)

  const common = {
    lang: getLang(),
    slot,
    teamName,
    otherTeamName,
    scores: [teams[0].score, teams[1].score] as [number, number],
    phase,
    roundTitle: title,
  }

  if ((phase === 'connections' || phase === 'sequences') && state.clueSet) {
    const buzzer = heldBuzzer(
      state,
      clueSetBuzzer(state.clueSet, slot, settings.clueSetSeconds),
    )
    const stage = state.clueSet.stage
    // The wake lock follows who is on the hook, which the bonus flips.
    const yourTurn =
      stage.kind === 'bonus'
        ? state.clueSet.activeTeam !== slot
        : state.clueSet.activeTeam === slot
    return { ...common, yourTurn, screen: 'buzzer', buzzer, wall: null }
  }

  if (phase === 'missingVowels' && state.vowels) {
    const buzzer = heldBuzzer(
      state,
      vowelsBuzzer(state.vowels, slot, settings.missingVowelsSeconds),
    )
    const yourTurn =
      state.vowels.stage === 'playing'
        ? !state.vowels.lockedOut.includes(slot)
        : state.vowels.stage === 'buzzed' && state.vowels.buzzed === slot
    return { ...common, yourTurn, screen: 'buzzer', buzzer, wall: null }
  }

  if (phase === 'tiebreak' && state.tiebreak) {
    const buzzer = tiebreakBuzzer(state.tiebreak, slot)
    // Everyone is on the hook while the clue is open; after the buzz it is the
    // team holding it, and the match is one answer from over either way.
    const yourTurn =
      state.tiebreak.stage === 'playing' ||
      (state.tiebreak.stage === 'buzzed' && state.tiebreak.buzzed === slot)
    return { ...common, yourTurn, screen: 'buzzer', buzzer, wall: null }
  }

  if (phase === 'wall' && state.wall) {
    const wall = wallView(state.wall, slot, settings.wallSeconds, state.paused)
    // Once the wall stops - solved, or out of time or lives - the host is
    // working the board and the phone's copy is stale, so even its owner is
    // put back to watching.
    const stopped =
      state.wall.stage === 'failed' ||
      state.wall.stage === 'naming' ||
      state.wall.stage === 'done'
    const playable = wall.yours && !stopped
    return {
      ...common,
      yourTurn: state.wall.team === slot,
      screen: playable ? 'wall' : 'spectate',
      buzzer: null,
      wall,
    }
  }

  return { ...common, yourTurn: false, screen: 'idle', buzzer: null, wall: null }
}
