import { describe, expect, it } from 'vitest'
import type { GameFile } from '@/engine/schema'
import type { LibraryEntry } from '../library'
import { NO_FILTER, languagesIn, organizeLibrary, type LibraryFilter } from '../organize'
import type { Season } from '../seasons'

/** Only what the library list reads; the rounds play no part in it. */
function entry(
  id: string,
  fields: Partial<GameFile> & { problems?: number } = {},
): LibraryEntry {
  const { problems = 0, ...game } = fields
  return {
    game: {
      schemaVersion: 2,
      id,
      title: id,
      createdAt: '2026-01-01T00:00:00.000Z',
      ...game,
    } as GameFile,
    problems,
  }
}

function season(id: string, gameIds: string[], fields: Partial<Season> = {}): Season {
  return { id, title: id, createdAt: '2026-01-01T00:00:00.000Z', gameIds, ...fields }
}

const filter = (fields: Partial<LibraryFilter>): LibraryFilter => ({ ...NO_FILTER, ...fields })

const ids = (entries: LibraryEntry[]) => entries.map((e) => e.game.id)

describe('organizeLibrary', () => {
  it('puts every game in Unsorted when there is no season', () => {
    const games = [entry('a'), entry('b')]
    const result = organizeLibrary(games, [], 'edited', NO_FILTER)
    expect(result.seasons).toEqual([])
    expect(ids(result.unsorted).sort()).toEqual(['a', 'b'])
    expect(result.filtering).toBe(false)
  })

  it('keeps episodes in season order and numbers them, whatever the sort', () => {
    const games = [entry('a', { title: 'Zebra' }), entry('b', { title: 'Apple' }), entry('c')]
    const result = organizeLibrary(games, [season('s', ['a', 'b'])], 'title', NO_FILTER)
    expect(result.seasons[0]!.episodes.map((e) => [e.entry.game.id, e.number])).toEqual([
      ['a', 1],
      ['b', 2],
    ])
    expect(ids(result.unsorted)).toEqual(['c'])
  })

  it('skips deleted games and files a game claimed twice in the first season only', () => {
    const games = [entry('a'), entry('b')]
    const result = organizeLibrary(
      games,
      [season('s1', ['gone', 'a']), season('s2', ['a', 'b'])],
      'created',
      NO_FILTER,
    )
    const [s1, s2] = [...result.seasons].sort((x, y) => x.season.id.localeCompare(y.season.id))
    expect(s1!.episodes.map((e) => [e.entry.game.id, e.number])).toEqual([['a', 1]])
    expect(s2!.episodes.map((e) => [e.entry.game.id, e.number])).toEqual([['b', 1]])
    expect(s1!.total).toBe(1)
  })

  it('counts ready episodes and drafts', () => {
    const games = [entry('a'), entry('b', { problems: 3 }), entry('c')]
    const [group] = organizeLibrary(games, [season('s', ['a', 'b', 'c'])], 'edited', NO_FILTER)
      .seasons
    expect(group!.total).toBe(3)
    expect(group!.ready).toBe(2)
  })

  describe('sorting', () => {
    const games = [
      entry('old', { title: 'Game 10', createdAt: '2026-01-01T00:00:00Z' }),
      entry('new', { title: 'game 9', createdAt: '2026-03-01T00:00:00Z' }),
      entry('touched', {
        title: 'Éclair',
        createdAt: '2026-02-01T00:00:00Z',
        updatedAt: '2026-04-01T00:00:00Z',
      }),
    ]

    it('by last edit, newest first', () => {
      expect(ids(organizeLibrary(games, [], 'edited', NO_FILTER).unsorted)).toEqual([
        'touched',
        'new',
        'old',
      ])
    })

    it('by creation, newest first', () => {
      expect(ids(organizeLibrary(games, [], 'created', NO_FILTER).unsorted)).toEqual([
        'new',
        'touched',
        'old',
      ])
    })

    it('by title, ignoring case and accents, with numbers in numeric order', () => {
      expect(ids(organizeLibrary(games, [], 'title', NO_FILTER, 'en').unsorted)).toEqual([
        'touched',
        'new',
        'old',
      ])
    })

    it('orders seasons too: by title, by creation, or by their latest edited episode', () => {
      const seasons = [
        season('s1', ['old'], { title: 'Season 10', createdAt: '2026-01-01T00:00:00Z' }),
        season('s2', ['touched'], { title: 'Season 2', createdAt: '2026-02-01T00:00:00Z' }),
        season('s3', [], { title: 'Season 3', createdAt: '2026-03-01T00:00:00Z' }),
      ]
      const order = (sort: 'title' | 'created' | 'edited') =>
        organizeLibrary(games, seasons, sort, NO_FILTER, 'en').seasons.map((g) => g.season.id)
      expect(order('title')).toEqual(['s2', 's3', 's1'])
      expect(order('created')).toEqual(['s3', 's2', 's1'])
      // s2 holds the game edited in April; the empty s3 counts from its creation.
      expect(order('edited')).toEqual(['s2', 's3', 's1'])
    })
  })

  describe('filtering', () => {
    const games = [
      entry('a', { title: 'Christmas Special', author: 'Sam' }),
      entry('b', { title: 'Summer Heat', problems: 2, language: 'fr' }),
      entry('c', { title: 'Autumn', author: 'Noël' }),
      entry('d', { title: 'Winter' }),
    ]
    const seasons = [season('s', ['a', 'b', 'c'], { title: 'Season Two' })]

    it('matches titles and authors, without case or accents', () => {
      const result = organizeLibrary(games, seasons, 'edited', filter({ query: 'noel' }))
      expect(result.seasons[0]!.episodes.map((e) => [e.entry.game.id, e.number])).toEqual([
        ['c', 3],
      ])
      expect(result.unsorted).toEqual([])
      expect(result.shown).toBe(1)
      expect(result.filtering).toBe(true)
    })

    it('hides a season with nothing to show, and keeps its totals unfiltered', () => {
      const result = organizeLibrary(games, seasons, 'edited', filter({ query: 'winter' }))
      expect(result.seasons).toEqual([])
      expect(ids(result.unsorted)).toEqual(['d'])
      const kept = organizeLibrary(games, seasons, 'edited', filter({ query: 'summer' }))
      expect(kept.seasons[0]!.total).toBe(3)
    })

    it('shows a whole season found by its title, still narrowed by the other filters', () => {
      const all = organizeLibrary(games, seasons, 'edited', filter({ query: 'season two' }))
      expect(all.seasons[0]!.episodes).toHaveLength(3)
      const ready = organizeLibrary(
        games,
        seasons,
        'edited',
        filter({ query: 'season two', status: 'ready' }),
      )
      expect(ready.seasons[0]!.episodes.map((e) => e.entry.game.id)).toEqual(['a', 'c'])
    })

    it('by status', () => {
      const drafts = organizeLibrary(games, [], 'edited', filter({ status: 'draft' }))
      expect(ids(drafts.unsorted)).toEqual(['b'])
      const ready = organizeLibrary(games, [], 'title', filter({ status: 'ready' }), 'en')
      expect(ids(ready.unsorted)).toEqual(['c', 'a', 'd'])
    })

    it('by language, a game without one being English', () => {
      const french = organizeLibrary(games, [], 'edited', filter({ language: 'fr' }))
      expect(ids(french.unsorted)).toEqual(['b'])
      const english = organizeLibrary(games, [], 'edited', filter({ language: 'en' }))
      expect(english.shown).toBe(3)
    })
  })
})

describe('languagesIn', () => {
  it('lists each language once, counting a game without one as English', () => {
    expect(languagesIn([entry('a'), entry('b', { language: 'fr' }), entry('c')])).toEqual([
      'en',
      'fr',
    ])
  })
})
