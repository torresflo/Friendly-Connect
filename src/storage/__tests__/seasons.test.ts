import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeGame } from '@/engine/__tests__/fixture'
import { SCHEMA_VERSION, type GameFile } from '@/engine/schema'
import { parseLibraryFile, seasonFile } from '../file'
import { deleteGame, listGames, saveGame } from '../library'
import {
  deleteSeason,
  fileGame,
  listSeasons,
  newSeason,
  replaceSeason,
  saveSeason,
  type Season,
} from '../seasons'
import { store } from './memoryIdb'

vi.mock('idb-keyval', () => import('./memoryIdb'))

beforeEach(() => store.clear())

function game(id: string, title = id): GameFile {
  return { ...makeGame(), id, title }
}

async function seasonIds(): Promise<Record<string, string[]>> {
  return Object.fromEntries((await listSeasons()).map((s) => [s.title, s.gameIds]))
}

async function twoSeasons(): Promise<[Season, Season]> {
  const one = await saveSeason({ ...newSeason('One'), createdAt: '2026-01-01T00:00:00Z' })
  const two = await saveSeason({ ...newSeason('Two'), createdAt: '2026-02-01T00:00:00Z' })
  return [one, two]
}

describe('season storage', () => {
  it('leaves games written before seasons exactly as they were', async () => {
    const before = game('a')
    await saveGame(before)
    await twoSeasons()
    const [entry] = await listGames()
    expect(entry!.game.rounds).toEqual(before.rounds)
    expect(entry!.game).not.toHaveProperty('season')
  })

  it('files a game in one season at a time', async () => {
    const [one, two] = await twoSeasons()
    await fileGame('a', one.id)
    await fileGame('b', one.id)
    expect(await seasonIds()).toEqual({ One: ['a', 'b'], Two: [] })

    await fileGame('a', two.id)
    expect(await seasonIds()).toEqual({ One: ['b'], Two: ['a'] })

    await fileGame('a', null)
    expect(await seasonIds()).toEqual({ One: ['b'], Two: [] })
  })

  it('files a game straight after another episode when asked', async () => {
    const [one] = await twoSeasons()
    for (const id of ['a', 'b', 'c']) await fileGame(id, one.id)
    await fileGame('copy', one.id, 'a')
    expect((await seasonIds()).One).toEqual(['a', 'copy', 'b', 'c'])
  })

  it('takes a deleted game out of its season', async () => {
    const [one] = await twoSeasons()
    await saveGame(game('a'))
    await fileGame('a', one.id)
    await deleteGame('a')
    expect((await seasonIds()).One).toEqual([])
  })

  it('keeps the games of a deleted season', async () => {
    const [one] = await twoSeasons()
    await saveGame(game('a'))
    await fileGame('a', one.id)
    await deleteSeason(one.id)
    expect(await seasonIds()).toEqual({ Two: [] })
    expect((await listGames()).map((e) => e.game.id)).toEqual(['a'])
  })

  it('an imported season claims its games from any other season', async () => {
    const [one, two] = await twoSeasons()
    await fileGame('a', one.id)
    await fileGame('b', one.id)
    await replaceSeason({ ...two, gameIds: ['b', 'c'] })
    expect(await seasonIds()).toEqual({ One: ['a'], Two: ['b', 'c'] })
  })

  it('skips an unreadable season record', async () => {
    store.set('season:broken', { id: 'broken' })
    await twoSeasons()
    expect((await listSeasons()).map((s) => s.title)).toEqual(['One', 'Two'])
  })
})

describe('season files', () => {
  const season: Season = {
    id: 'season-x',
    title: 'Winter league',
    createdAt: '2026-01-01T00:00:00Z',
    gameIds: ['ignored'],
  }

  it('round-trips a season and its games in episode order', () => {
    const games = [game('g2', 'Second'), game('g1', 'First')]
    const result = parseLibraryFile(JSON.stringify(seasonFile(season, games)))
    expect(result.ok && result.kind).toBe('season')
    if (!result.ok || result.kind !== 'season') return
    expect(result.season).toEqual({ ...season, gameIds: ['g2', 'g1'] })
    expect(result.games.map((g) => g.title)).toEqual(['Second', 'First'])
  })

  it('still reads a lone game file as a game', () => {
    const result = parseLibraryFile(JSON.stringify(game('solo')))
    expect(result.ok && result.kind).toBe('game')
  })

  it('migrates older games inside a season', () => {
    const old = { ...game('old'), schemaVersion: 1 } as unknown as GameFile
    const result = parseLibraryFile(JSON.stringify(seasonFile(season, [old])))
    expect(result.ok).toBe(true)
    if (result.ok && result.kind === 'season') {
      expect(result.games[0]!.schemaVersion).toBe(SCHEMA_VERSION)
    }
  })

  it('turns the whole season away when one episode is broken, naming it', () => {
    const broken = { ...game('bad', 'Broken one'), rounds: {} } as unknown as GameFile
    const result = parseLibraryFile(JSON.stringify(seasonFile(season, [game('ok'), broken])))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatch(/^Episode 2 \("Broken one"\)/)
  })

  it('refuses a season from a newer app, and one that is not a season', () => {
    const newer = { ...seasonFile(season, []), formatVersion: 99 }
    expect(parseLibraryFile(JSON.stringify(newer))).toMatchObject({ ok: false })
    const shapeless = { format: 'friendly-connect-season', games: 'nope' }
    expect(parseLibraryFile(JSON.stringify(shapeless))).toEqual({
      ok: false,
      error: 'This file does not look like a Friendly Connect season.',
    })
  })
})
