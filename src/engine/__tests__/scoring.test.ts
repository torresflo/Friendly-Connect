import { describe, expect, it } from 'vitest'
import { cluePoints, maxClues, wallLivesActive, wallScore } from '../scoring'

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
