import { describe, expect, it } from 'vitest'
import { initMatch, matchReducer } from '@/engine/machine/match'
import type { MatchAction, MatchState } from '@/engine/machine/types'
import { CLUE_SET_SECONDS } from '@/engine/scoring'
import { makeGame, groupTileIds } from '@/engine/__tests__/fixture'
import { deviceView, tileAlias, tileFromAlias } from '../view'
import type { Slot } from '../protocol'

const game = makeGame()

function run(state: MatchState, actions: MatchAction[]): MatchState {
  return actions.reduce(matchReducer, state)
}

/** On the first question of Connections, past the card that introduces it. */
function started(): MatchState {
  return run(initMatch(game), [
    { type: 'SET_TEST_MODE', enabled: true },
    { type: 'START_MATCH', firstTeam: 0 },
    { type: 'NEXT_ROUND' },
  ])
}

function atWall(): MatchState {
  return run(started(), [
    { type: 'GO_TO_ROUND', round: 'wall', firstTeam: 0 },
    { type: 'PICK_WALL', glyph: 'lion' },
    { type: 'REVEAL_WALL' },
  ])
}

/** A level match at the spare clue, which is the only way to reach it. */
function atTiebreak(): MatchState {
  const level = { ...run(started(), [{ type: 'GO_TO_ROUND', round: 'missingVowels' }]), vowels: null }
  return matchReducer(level, { type: 'NEXT_ROUND' })
}

/**
 * The security property, asserted rather than assumed.
 *
 * `MatchState` embeds the whole GameFile, so the projection is the only thing
 * standing between a phone and every answer in the match. This drives real
 * states through the real reducers and greps the serialised view for anything
 * the team is supposed to work out for itself.
 */
describe('the spoiler boundary', () => {
  const secrets = [
    ...game.rounds.connections.map((puzzle) => puzzle.answer),
    ...game.rounds.sequences.map((puzzle) => puzzle.answer),
    // Host notes are the host's alone. They are not projected either - see
    // src/player - so a phone is doubly the wrong place for them.
    ...game.rounds.connections.flatMap((puzzle) => puzzle.notes ?? []),
    ...game.rounds.sequences.flatMap((puzzle) => puzzle.notes ?? []),
    ...game.rounds.walls.flatMap((wall) => wall.groups.flatMap((group) => group.notes ?? [])),
    ...game.rounds.walls.flatMap((wall) => wall.groups.map((group) => group.connection)),
    ...game.rounds.walls.flatMap((wall) => wall.groups.map((group) => group.id)),
    ...game.rounds.missingVowels.flatMap((group) => group.items.map((item) => item.answer)),
    ...game.rounds.missingVowels.map((group) => group.category),
    // The spare clue is one more answer nobody may read off a phone.
    game.rounds.tiebreak!.item.answer,
    game.rounds.tiebreak!.category,
  ]

  const states: [string, MatchState][] = [
    ['setup', initMatch(game)],
    // A round's title card carries the rules and nothing anybody wrote, so
    // there is nothing on it to leak - which is worth pinning, not assuming.
    ['round card', matchReducer(initMatch(game), { type: 'START_MATCH', firstTeam: 0 })],
    ['connections', run(started(), [{ type: 'PICK_GLYPH', glyph: 'two-reeds' }, { type: 'REVEAL_NEXT' }])],
    ['connections answer', run(started(), [
      { type: 'PICK_GLYPH', glyph: 'two-reeds' },
      { type: 'REVEAL_NEXT' },
      { type: 'BUZZ', team: 0 },
      { type: 'CORRECT' },
    ])],
    ['sequences', run(started(), [
      { type: 'GO_TO_ROUND', round: 'sequences', firstTeam: 0 },
      { type: 'PICK_GLYPH', glyph: 'lion' },
      { type: 'REVEAL_NEXT' },
    ])],
    ['wall picking', run(started(), [{ type: 'GO_TO_ROUND', round: 'wall', firstTeam: 0 }])],
    ['wall solving', atWall()],
    ['wall part solved', run(atWall(), groupTileIds(game, 0, 0).map(
      (tileId): MatchAction => ({ type: 'SELECT_TILE', tileId }),
    ))],
    ['wall naming', run(atWall(), [
      ...groupTileIds(game, 0, 0).map((tileId): MatchAction => ({ type: 'SELECT_TILE', tileId })),
      ...groupTileIds(game, 0, 1).map((tileId): MatchAction => ({ type: 'SELECT_TILE', tileId })),
      ...groupTileIds(game, 0, 2).map((tileId): MatchAction => ({ type: 'SELECT_TILE', tileId })),
    ])],
    ['missing vowels', run(started(), [
      { type: 'GO_TO_ROUND', round: 'missingVowels' },
      { type: 'START_CATEGORY' },
    ])],
    ['missing vowels revealed', run(started(), [
      { type: 'GO_TO_ROUND', round: 'missingVowels' },
      { type: 'START_CATEGORY' },
      { type: 'BUZZ', team: 1 },
      { type: 'VOWELS_VERDICT', correct: true },
    ])],
    ['sudden death', run(atTiebreak(), [{ type: 'START_CATEGORY' }])],
    ['sudden death buzzed', run(atTiebreak(), [
      { type: 'START_CATEGORY' },
      { type: 'BUZZ', team: 0 },
    ])],
    ['sudden death won', run(atTiebreak(), [
      { type: 'START_CATEGORY' },
      { type: 'BUZZ', team: 0 },
      { type: 'VOWELS_VERDICT', correct: true },
    ])],
  ]

  for (const [name, state] of states) {
    for (const slot of [0, 1] as Slot[]) {
      it(`leaks nothing to slot ${slot} during ${name}`, () => {
        const json = JSON.stringify(deviceView(state, slot))
        for (const secret of secrets) {
          expect(json, `leaked "${secret}"`).not.toContain(secret)
        }
      })
    }
  }

  it('never carries the game file itself', () => {
    const json = JSON.stringify(deviceView(atWall(), 0))
    expect(json).not.toContain(game.title)
    expect(json).not.toContain('schemaVersion')
  })
})

describe('wall tiles', () => {
  it('names tiles by board position, never by the engine id that encodes the group', () => {
    const state = atWall()
    const view = deviceView(state, 0)
    expect(view.wall).not.toBeNull()
    for (const tile of view.wall!.tiles) {
      // The engine's ids look like `wall0-g0:2`. None of that may survive.
      expect(tile.id).toMatch(/^\d+$/)
    }
  })

  it('gives every tile a distinct name, so four taps are four tiles', () => {
    const view = deviceView(atWall(), 0)
    const ids = view.wall!.tiles.map((tile) => tile.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toHaveLength(16)
  })

  it('round-trips an alias back to the engine id it came from', () => {
    const wall = atWall().wall!
    for (const tile of wall.tiles) {
      const alias = tileAlias(wall, tile.id)
      expect(alias).not.toBeNull()
      expect(tileFromAlias(wall, alias!)).toBe(tile.id)
    }
  })

  it('refuses an alias that is not a tile', () => {
    const wall = atWall().wall!
    for (const bad of ['99', '-1', 'wall0-g0:0', '', 'abc', '1.5']) {
      expect(tileFromAlias(wall, bad)).toBeNull()
    }
  })

  it('puts resolved rows first, in the order the team got them', () => {
    const state = run(atWall(), [
      ...groupTileIds(game, 0, 1).map((tileId): MatchAction => ({ type: 'SELECT_TILE', tileId })),
    ])
    const tiles = deviceView(state, 0).wall!.tiles
    expect(tiles.slice(0, 4).every((tile) => tile.row === 1)).toBe(true)
    expect(tiles.slice(4).every((tile) => tile.row === null)).toBe(true)
  })

  it('reports the selection in the device\'s own vocabulary', () => {
    const wall = atWall().wall!
    const firstTile = wall.tiles[0]!
    const state = run(atWall(), [{ type: 'SELECT_TILE', tileId: firstTile.id }])
    expect(deviceView(state, 0).wall!.selected).toEqual(['0'])
  })

  it('is playable only for the team whose wall it is', () => {
    const state = atWall()
    expect(deviceView(state, 0).screen).toBe('wall')
    expect(deviceView(state, 0).wall!.yours).toBe(true)
    expect(deviceView(state, 1).screen).toBe('spectate')
    expect(deviceView(state, 1).wall!.yours).toBe(false)
  })

  it('puts even the owning team back to watching once naming starts', () => {
    const state = run(atWall(), [
      ...groupTileIds(game, 0, 0).map((tileId): MatchAction => ({ type: 'SELECT_TILE', tileId })),
      ...groupTileIds(game, 0, 1).map((tileId): MatchAction => ({ type: 'SELECT_TILE', tileId })),
      ...groupTileIds(game, 0, 2).map((tileId): MatchAction => ({ type: 'SELECT_TILE', tileId })),
    ])
    expect(state.wall?.stage).toBe('naming')
    expect(deviceView(state, 0).screen).toBe('spectate')
  })
})

describe('the buzzer', () => {
  it('arms only the active team, and only once a clue is up', () => {
    const picked = run(started(), [{ type: 'PICK_GLYPH', glyph: 'two-reeds' }])
    expect(deviceView(picked, 0).buzzer?.armed).toBe(false)
    expect(deviceView(picked, 0).buzzer?.reason).toBe('Wait for the first clue')

    const revealed = run(picked, [{ type: 'REVEAL_NEXT' }])
    expect(deviceView(revealed, 0).buzzer?.armed).toBe(true)
    expect(deviceView(revealed, 1).buzzer?.armed).toBe(false)
    expect(deviceView(revealed, 1).buzzer?.reason).toBe('Not your question')
  })

  it('closes the buzzer when the question runs out of time', () => {
    let out = run(started(), [{ type: 'PICK_GLYPH', glyph: 'two-reeds' }, { type: 'REVEAL_NEXT' }])
    expect(deviceView(out, 0).buzzer?.armed).toBe(true)

    for (let i = 0; i < CLUE_SET_SECONDS; i++) out = matchReducer(out, { type: 'TICK' })
    expect(deviceView(out, 0).buzzer).toMatchObject({ armed: false, reason: "Time's up" })
  })

  it('closes the buzzer and stops the clock while the match is paused', () => {
    const paused = run(started(), [
      { type: 'PICK_GLYPH', glyph: 'two-reeds' },
      { type: 'REVEAL_NEXT' },
      { type: 'SET_PAUSED', paused: true },
    ])
    expect(deviceView(paused, 0).buzzer).toMatchObject({
      armed: false,
      running: false,
      reason: 'Paused',
    })
    const wall = run(atWall(), [{ type: 'SET_PAUSED', paused: true }])
    expect(deviceView(wall, 0).wall).toMatchObject({ paused: true, running: false })
  })

  it('closes both buzzers once one has landed, and says who has it', () => {
    const buzzed = run(started(), [
      { type: 'PICK_GLYPH', glyph: 'two-reeds' },
      { type: 'REVEAL_NEXT' },
      { type: 'BUZZ', team: 0 },
    ])
    expect(deviceView(buzzed, 0).buzzer).toMatchObject({ armed: false, buzzedBy: 0, reason: 'You buzzed in' })
    expect(deviceView(buzzed, 1).buzzer).toMatchObject({ armed: false, buzzedBy: 0, reason: 'They buzzed in' })
  })

  it('opens round 4 to both teams, and passes the clue on a miss', () => {
    const playing = run(started(), [
      { type: 'GO_TO_ROUND', round: 'missingVowels' },
      { type: 'START_CATEGORY' },
    ])
    expect(deviceView(playing, 0).buzzer?.armed).toBe(true)
    expect(deviceView(playing, 1).buzzer?.armed).toBe(true)

    // Nobody buzzes for a pass, so neither phone is armed - but the team now
    // on the hook is told the clue is theirs to answer.
    const missed = run(playing, [{ type: 'BUZZ', team: 0 }, { type: 'VOWELS_VERDICT', correct: false }])
    expect(deviceView(missed, 0).buzzer).toMatchObject({
      armed: false,
      lockedOut: true,
      reason: 'Passed to them',
    })
    expect(deviceView(missed, 1).buzzer).toMatchObject({
      armed: false,
      buzzedBy: 1,
      reason: 'Over to you - answer now',
    })
    expect(deviceView(missed, 1).yourTurn).toBe(true)
  })

  it('arms both phones in sudden death, and shows no clock behind them', () => {
    const playing = run(atTiebreak(), [{ type: 'START_CATEGORY' }])
    for (const slot of [0, 1] as Slot[]) {
      expect(deviceView(playing, slot).buzzer).toMatchObject({
        armed: true,
        // No clock: totalSeconds of 0 is what tells the phone to draw none,
        // because this round cannot run out.
        totalSeconds: 0,
        running: false,
      })
      expect(deviceView(playing, slot).roundTitle).toBe('Sudden death')
    }
  })

  it('locks nobody out of the spare clue, because one buzz ends it', () => {
    const buzzed = run(atTiebreak(), [{ type: 'START_CATEGORY' }, { type: 'BUZZ', team: 0 }])
    expect(deviceView(buzzed, 0).buzzer).toMatchObject({
      armed: false,
      lockedOut: false,
      reason: 'You buzzed in',
    })
    expect(deviceView(buzzed, 1).buzzer).toMatchObject({
      armed: false,
      lockedOut: false,
      reason: 'They buzzed in',
    })

    // A miss does not hand the clue on - it hands the match on - so there is
    // no state where one phone is armed and the other is not.
    const missed = matchReducer(buzzed, { type: 'VOWELS_VERDICT', correct: false })
    for (const slot of [0, 1] as Slot[]) {
      expect(deviceView(missed, slot).buzzer).toMatchObject({ armed: false, lockedOut: false })
    }
  })
})

describe('yourTurn, which drives the wake lock', () => {
  it('is nobody during setup and the final scores', () => {
    for (const slot of [0, 1] as Slot[]) {
      expect(deviceView(initMatch(game), slot).yourTurn).toBe(false)
    }
  })

  it('follows the active team in rounds 1 and 2', () => {
    const revealed = run(started(), [
      { type: 'PICK_GLYPH', glyph: 'two-reeds' },
      { type: 'REVEAL_NEXT' },
    ])
    expect(deviceView(revealed, 0).yourTurn).toBe(true)
    expect(deviceView(revealed, 1).yourTurn).toBe(false)
  })

  it('flips to the opposition for the bonus, who are the ones on the hook', () => {
    const bonus = run(started(), [
      { type: 'PICK_GLYPH', glyph: 'two-reeds' },
      { type: 'REVEAL_NEXT' },
      { type: 'WRONG' },
    ])
    expect(bonus.clueSet?.stage.kind).toBe('bonus')
    expect(deviceView(bonus, 0).yourTurn).toBe(false)
    expect(deviceView(bonus, 1).yourTurn).toBe(true)
  })

  it('stays with the wall\'s owner for the whole round, naming included', () => {
    expect(deviceView(atWall(), 0).yourTurn).toBe(true)
    expect(deviceView(atWall(), 1).yourTurn).toBe(false)
  })

  it('is both teams while round 4 is live, then only whoever buzzed', () => {
    const playing = run(started(), [
      { type: 'GO_TO_ROUND', round: 'missingVowels' },
      { type: 'START_CATEGORY' },
    ])
    expect(deviceView(playing, 0).yourTurn).toBe(true)
    expect(deviceView(playing, 1).yourTurn).toBe(true)

    const buzzed = run(playing, [{ type: 'BUZZ', team: 1 }])
    expect(deviceView(buzzed, 0).yourTurn).toBe(false)
    expect(deviceView(buzzed, 1).yourTurn).toBe(true)
  })
})

describe('the shape of the view', () => {
  it('carries both scores and names the opposition', () => {
    const scored = run(started(), [{ type: 'ADJUST_SCORE', team: 1, delta: 5 }])
    const view = deviceView(scored, 0)
    expect(view.scores).toEqual([0, 5])
    expect(view.teamName).toBe(scored.teams[0].name)
    expect(view.otherTeamName).toBe(scored.teams[1].name)
  })

  it('sits idle before the match and after it', () => {
    expect(deviceView(initMatch(game), 0).screen).toBe('idle')
    expect(deviceView(initMatch(game), 0).roundTitle).toBe('Set up')
  })
})
