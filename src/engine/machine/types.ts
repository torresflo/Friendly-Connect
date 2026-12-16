import type { GameFile } from '../schema'
import type { GlyphId } from '../glyphs'

export type TeamIndex = 0 | 1

export type Team = {
  name: string
  score: number
}

export type MatchSettings = {
  clueSetSeconds: number
  wallSeconds: number
  missingVowelsSeconds: number
}

export type RoundId = 'connections' | 'sequences' | 'wall' | 'missingVowels'

/**
 * Which screen the match is on. `setup` is before kickoff, `final` is after.
 *
 * `intro` is the card in front of a round: its name and what it is, up on the
 * projector while the host explains the rules. Every round in `ROUND_ORDER`
 * gets one and nothing else does - sudden death least of all, which is round
 * 4's rules carried on rather than a round of its own.
 *
 * `tiebreak` is not a `RoundId`: it is not in `ROUND_ORDER`, nothing schedules
 * it and test mode cannot jump to it. It happens, or it does not, depending on
 * the scores when round 4 ends.
 */
export type MatchPhase = 'setup' | 'intro' | RoundId | 'tiebreak' | 'final'

/* --------------------------------------------- the card before a round */

/**
 * The round about to be played, held while its title card is up.
 *
 * It carries `firstTeam` because the card sits between deciding whose turn it
 * is and the round finding out: the answer is worked out when the round before
 * ends, and has to survive the card to reach `enterRound`.
 *
 * The words on the card are not here. They are the same for every game and
 * every match - `roundIntro` in `src/i18n/names.ts` - so storing a copy per match
 * would only be a copy that could go stale.
 */
export type IntroState = {
  round: RoundId
  firstTeam: TeamIndex
}

/* ------------------------------------------------ rounds 1 & 2 (shared) */

/**
 * Connections and Sequences are the same machine with different clue counts
 * and point tables, so they share one state shape and one reducer.
 */
export type ClueSetStage =
  /** Active team is choosing a hieroglyph. */
  | { kind: 'picking' }
  /**
   * Clues are on the board and the clock is running. Nobody can be marked
   * right yet - the active team has to buzz first.
   */
  | { kind: 'revealing'; glyph: GlyphId; revealed: number }
  /**
   * The active team has buzzed. The clock is stopped and the question's value
   * is frozen at `revealed` clues: this is the one moment points can be given,
   * and there is no second buzz if the answer is wrong.
   */
  | { kind: 'buzzed'; glyph: GlyphId; revealed: number; team: TeamIndex }
  /**
   * Active team missed. Every clue goes up and the opposition gets one shot at
   * the bonus point, so `revealed` here is always the full board.
   */
  | { kind: 'bonus'; glyph: GlyphId; revealed: number }
  /** Answer is on screen. `awarded` went to `awardedTo`. */
  | {
      kind: 'answer'
      glyph: GlyphId
      revealed: number
      awarded: number
      awardedTo: TeamIndex | null
    }

export type ClueSetState = {
  round: 'connections' | 'sequences'
  activeTeam: TeamIndex
  /** Hieroglyphs already played this round. */
  taken: GlyphId[]
  secondsLeft: number
  running: boolean
  stage: ClueSetStage
  /**
   * Which clue the room is listening to, on a question whose clues are music.
   *
   * The engine never opens the game file here, so it does not know a question's
   * kind: this says which clue is *live*, not that anything is sounding. A
   * words question sets it exactly the same way and the board simply has
   * nothing to play, which keeps clue kinds out of the rulebook entirely.
   *
   * `playing` is false only on the pass's cursor: the index the active team
   * reached, sounding nothing, kept because the pass replays in order and has
   * to know how far it has got. Null is a question with no clue live at all -
   * before the first reveal, at the buzz, and as the answer goes up.
   *
   * `press` counts the times a clue has been started this question, and exists
   * because the answer can be asked for the same clue twice running: without
   * it the second ask would be the state the board is already in, and a track
   * that had played to its end would have no way of playing again.
   */
  audio: { index: number; playing: boolean; press: number } | null
}

/* ------------------------------------------------------ round 3: the wall */

export type WallTile = {
  id: string
  text: string
  /** Which of the four groups this tile really belongs to. */
  groupId: string
}

export type SolvedGroup = {
  groupId: string
  tileIds: string[]
}

/**
 * `failed` is where a wall that ran out of time or lives stops. Nothing is
 * given away by arriving there - it exists so the host can put the four
 * groups up, and then ask the team for the connections. A wall the team
 * finished goes straight from `solving` to `naming`; there is nothing left to
 * show it.
 */
export type WallStage = 'picking' | 'ready' | 'solving' | 'failed' | 'naming' | 'done'

export type WallRoundState = {
  /** Whose wall this is. The setup screen's pick plays first, then the other. */
  team: TeamIndex
  /**
   * The hieroglyph the team picked, and so which of the two walls they play.
   * Null while they are still choosing. The wall itself is looked up from it
   * rather than stored, so editing the game file cannot leave a stale copy.
   */
  glyph: GlyphId | null
  /** Hieroglyphs the other team has already taken. */
  taken: GlyphId[]
  /**
   * Empty until the wall is revealed. Picking a hieroglyph only chooses which
   * wall it will be - the sixteen tiles are laid out when the host puts them
   * up, the way rounds 1 and 2 hold their clues back.
   */
  tiles: WallTile[]
  selected: string[]
  /** In the order the team resolved them. */
  solved: SolvedGroup[]
  /** Wrong attempts made while lives were active. */
  strikes: number
  secondsLeft: number
  running: boolean
  /**
   * Incremented on every wrong attempt. A counter rather than a flag so two
   * wrong attempts in a row still register as two distinct animations.
   */
  shakeToken: number
  /**
   * The four tiles of the last wrong attempt. A rejection is about those four
   * and not about the wall, so the board has to be able to say which they
   * were - and it cannot work them out: the fourth tile is checked the moment
   * it lands, so `selected` is already empty by the time anything renders and
   * never held the fourth id at all. Reading like `shakeToken`, it is a record
   * of the last rejection rather than a live selection, and it stays put until
   * the next one; what says the shake is over is the board's own timer.
   */
  rejected: string[]
  /** True once the clock ran out or the lives were spent. */
  frozen: boolean
  /**
   * Whether the host has put the groups the team never found up on the board.
   * Only ever true on a wall that stopped unfinished, and it says nothing
   * about the connections - those still arrive one at a time during naming.
   */
  solutionShown: boolean
  stage: WallStage
  /**
   * Naming order: groups the team resolved first, then whatever was left.
   * `namingResults[i]` is the host's verdict on that group's connection.
   */
  namingOrder: string[]
  namingIndex: number
  /**
   * Whether the connection now up for naming is on the board. Nothing is
   * given away when the wall stops - the host reveals one at a time.
   */
  namingRevealed: boolean
  namingResults: boolean[]
  /** Points this wall was worth, filled in when `stage` becomes 'done'. */
  awarded: number | null
}

/* --------------------------------------------- round 4: missing vowels */

export type VowelsStage =
  /** Announcing the category before its clues. */
  | 'category'
  /** Clue on the board, waiting for a buzz. */
  | 'playing'
  /** A team is on the hook: they buzzed, or the clue was passed to them. */
  | 'buzzed'
  /** The answer is on screen. */
  | 'revealed'
  /** Round over - all clues played, or the clock ran out. */
  | 'done'

export type VowelsState = {
  groupIndex: number
  itemIndex: number
  secondsLeft: number
  /**
   * One clock for the whole round. It starts with the first category and
   * does not stop again - buzzes, verdicts and category cards all run on it.
   */
  running: boolean
  stage: VowelsStage
  buzzed: TeamIndex | null
  /**
   * Teams that already answered this clue wrongly. The first one to miss
   * hands the clue to the other; once both are here, nobody has it.
   */
  lockedOut: TeamIndex[]
  /** True when the round ended because the clock expired. */
  timedOut: boolean
  /**
   * How long the live clue has been up unanswered, in seconds - for the host
   * to judge when to skip it. It counts on the round clock's ticks while the
   * clue is open or a team is answering, freezes once the answer is up, and
   * starts again from zero with the next clue. Nothing in the rules reads it.
   */
  clueSeconds: number
}

/* ------------------------------------------------- sudden death (a tie) */

export type TiebreakStage =
  /** Announcing the category the spare clue belongs to. */
  | 'category'
  /** The clue is on the board and open to both teams. */
  | 'playing'
  /** A team has buzzed. Whatever they say next ends the match. */
  | 'buzzed'
  /** The verdict is in. The match has a winner. */
  | 'done'

/**
 * One clue, one buzz, and no clock.
 *
 * There is no list of teams that have missed, because a team can only miss
 * once: the penalty for a wrong answer hands the match to the other team on
 * the spot. Nothing is ever passed on and nothing reopens.
 */
export type TiebreakState = {
  stage: TiebreakStage
  buzzed: TeamIndex | null
}

/* ------------------------------------------------------------ the match */

export type MatchState = {
  game: GameFile
  settings: MatchSettings
  teams: [Team, Team]
  phase: MatchPhase
  /** Live only while `phase` is 'intro' - the round whose card is up. */
  intro: IntroState | null
  /** Live only while `phase` is 'connections' or 'sequences'. */
  clueSet: ClueSetState | null
  wall: WallRoundState | null
  vowels: VowelsState | null
  /** Live only while `phase` is 'tiebreak' - which only a level match reaches. */
  tiebreak: TiebreakState | null
  /**
   * The emergency stop: a phone has dropped out, the projector has died. The
   * live round is left exactly as it was - its own `running` still says the
   * clock is on - and nothing in it moves until the host resumes. Only ever
   * true over a clock that is counting; see `clockOn`.
   */
  paused: boolean
  /**
   * Rehearsal mode. Off for a real match. It unlocks `GO_TO_ROUND`, so any
   * round can be opened without playing the ones before it. It changes no rule
   * and no point value - only what the host may reach.
   *
   * It changes nothing on the projected board either: a rehearsal has to look
   * to the room exactly like the real thing, or it is not much of a rehearsal.
   * What the host needs to check a wall is on the host screen, which carries
   * every connection whether this is on or off.
   */
  testMode: boolean
  /**
   * Who plays first, as chosen on the setup screen. Fixed by `START_MATCH`; it
   * opens Connections and plays the first wall (`firstTeamFor`).
   */
  setupFirst: TeamIndex
}

/* ------------------------------------------------------------- actions */

export type MatchAction =
  /* setup */
  | { type: 'SET_TEAM_NAME'; team: TeamIndex; name: string }
  | { type: 'SET_FIRST_TEAM'; team: TeamIndex }
  | { type: 'SET_SETTINGS'; settings: Partial<MatchSettings> }
  | { type: 'START_MATCH'; firstTeam: TeamIndex }
  /* clocks - the UI ticks, the engine owns the consequences */
  | { type: 'TICK' }
  /** Holds the whole round, not just its clock. Refused when no clock is on. */
  | { type: 'SET_PAUSED'; paused: boolean }
  /* rounds 1 & 2 */
  | { type: 'PICK_GLYPH'; glyph: GlyphId }
  | { type: 'REVEAL_NEXT' }
  /* BUZZ is shared with round 4; in rounds 1 & 2 only the active team may use it. */
  | { type: 'CORRECT' }
  | { type: 'WRONG' }
  | { type: 'NEXT_QUESTION' }
  /*
   * Sounding a music clue with no reveal behind it, which the two stages after
   * the buzz need: the whole board is up by then, so there is nothing left to
   * reveal and a clue can only be asked for by name. Nothing cuts a clue but
   * another clue - a track runs to its end unless the host moves on.
   *
   * `index` counts the cards of the finished board, so on Sequences the last
   * of them is the fourth the team had to name. Which of them may be asked for
   * is the stage's business: the pass has heard some of them already and must
   * never hear the fourth, the answer may play any of them, in any order.
   */
  | { type: 'PLAY_CLUE_AUDIO'; index: number }
  /**
   * Silence, which only the answer stage has. While the question is being
   * played a track is stopped by the next thing happening and by nothing else;
   * once the answer is up the host is playing the board for the room and has
   * to be able to say when it has heard enough.
   */
  | { type: 'STOP_CLUE_AUDIO' }
  /* round 3 */
  | { type: 'PICK_WALL'; glyph: GlyphId }
  /** Puts all sixteen tiles up at once and starts the clock. */
  | { type: 'REVEAL_WALL' }
  /*
   * `team` says whose hands these are. A companion device fills it in so the
   * wall can refuse the team whose wall it is not; the host omits it and is
   * always allowed, which is why every existing caller is unaffected.
   */
  | { type: 'SELECT_TILE'; tileId: string; team?: TeamIndex }
  | { type: 'CLEAR_SELECTION'; team?: TeamIndex }
  /** Resolves the board for the room after a failed wall. Shows no connection. */
  | { type: 'SHOW_WALL_SOLUTION' }
  /** Leaves the failed wall on screen and starts asking for the connections. */
  | { type: 'BEGIN_NAMING' }
  | { type: 'REVEAL_CONNECTION' }
  | { type: 'NAME_VERDICT'; correct: boolean }
  | { type: 'NEXT_WALL' }
  /* round 4 - and sudden death, which is one more clue of the same kind and so
     announces, buzzes and is marked with the very same actions */
  | { type: 'START_CATEGORY' }
  | { type: 'BUZZ'; team: TeamIndex }
  | { type: 'VOWELS_VERDICT'; correct: boolean }
  | { type: 'NEXT_CLUE' }
  /* navigation */
  | { type: 'NEXT_ROUND' }
  | { type: 'ADJUST_SCORE'; team: TeamIndex; delta: number }
  /* test mode */
  | { type: 'SET_TEST_MODE'; enabled: boolean }
  /** Opens a round out of order. Ignored unless test mode is on. */
  | { type: 'GO_TO_ROUND'; round: RoundId; firstTeam?: TeamIndex }
