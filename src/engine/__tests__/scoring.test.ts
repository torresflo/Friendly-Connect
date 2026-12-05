import { describe, expect, it } from 'vitest'
import {
  MISSING_VOWELS_CLUE_WARN_SECONDS,
  MISSING_VOWELS_CORRECT,
  MISSING_VOWELS_INCORRECT,
  TIEBREAK_CORRECT,
  TIEBREAK_INCORRECT,
  cluePoints,
  maxClues,
  wallLivesActive,
  wallScore,
} from '../scoring'

describe('cluePoints', () => {
  it('awards 5/3/2/1 in Connections', () => {
    expect(cluePoints('connections', 1)).toBe(5)
    expect(cluePoints('connections', 2)).toBe(3)
    expect(cluePoints('connections', 3)).toBe(2)
    expect(cluePoints('connections', 4)).toBe(1)
  })

  it('awards 5/3/2 in Sequences and has no fourth tier', () => {
    expect(cluePoints('sequences', 1)).toBe(5)
    expect(cluePoints('sequences', 2)).toBe(3)
    expect(cluePoints('sequences', 3)).toBe(2)
    expect(cluePoints('sequences', 4)).toBe(0)
  })

  it('awards nothing for an impossible reveal count', () => {
    expect(cluePoints('connections', 0)).toBe(0)
    expect(cluePoints('connections', -1)).toBe(0)
    expect(cluePoints('connections', 5)).toBe(0)
  })
})

describe('maxClues', () => {
  it('shows four in Connections and three in Sequences', () => {
    expect(maxClues('connections')).toBe(4)
    expect(maxClues('sequences')).toBe(3)
  })
})

describe('missing vowels', () => {
  it('is a point on, a point off', () => {
    expect(MISSING_VOWELS_CORRECT).toBe(1)
    expect(MISSING_VOWELS_INCORRECT).toBe(-1)
  })

  it('flags a clue to the host after 15 seconds', () => {
    expect(MISSING_VOWELS_CLUE_WARN_SECONDS).toBe(15)
  })

  it('scores the spare clue exactly as round 4 does', () => {
    // The scores are level when it goes up, so either verdict settles it: the
    // point puts the team that buzzed ahead, the penalty puts them behind.
    expect(TIEBREAK_CORRECT).toBe(1)
    expect(TIEBREAK_INCORRECT).toBe(-1)
  })
})

describe('wallScore', () => {
  it('gives a point per group and a point per named connection', () => {
    expect(wallScore({ groupsSolved: 0, connectionsNamed: 0 })).toBe(0)
    expect(wallScore({ groupsSolved: 2, connectionsNamed: 0 })).toBe(2)
    expect(wallScore({ groupsSolved: 2, connectionsNamed: 3 })).toBe(5)
    expect(wallScore({ groupsSolved: 3, connectionsNamed: 4 })).toBe(7)
  })

  it('awards the perfect-wall bonus only for 4 groups AND 4 connections', () => {
    expect(wallScore({ groupsSolved: 4, connectionsNamed: 4 })).toBe(10)
    expect(wallScore({ groupsSolved: 4, connectionsNamed: 3 })).toBe(7)
    expect(wallScore({ groupsSolved: 3, connectionsNamed: 4 })).toBe(7)
  })

  it('never exceeds 10 even with nonsense input', () => {
    expect(wallScore({ groupsSolved: 9, connectionsNamed: 9 })).toBe(10)
    expect(wallScore({ groupsSolved: -3, connectionsNamed: -3 })).toBe(0)
  })
})

describe('wallLivesActive', () => {
  it('allows unlimited wrong attempts until two groups are solved', () => {
    expect(wallLivesActive(0)).toBe(false)
    expect(wallLivesActive(1)).toBe(false)
  })

  it('starts counting lives from the second solved group', () => {
    expect(wallLivesActive(2)).toBe(true)
    expect(wallLivesActive(3)).toBe(true)
  })
})
