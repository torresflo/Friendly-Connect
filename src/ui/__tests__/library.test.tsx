// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { Menu } from '../routes/Menu'
import { APP_VERSION } from '@/version'
import type { DesktopBridge } from '@/desktop'
import { makeGame } from '@/engine/__tests__/fixture'
import type { GameFile } from '@/engine/schema'
import type { Season } from '@/storage/seasons'
import { store } from '@/storage/__tests__/memoryIdb'

/**
 * The library screen over the real library and season storage. jsdom has no
 * IndexedDB, so `idb-keyval` is an in-memory map the tests can seed and read.
 */
vi.mock('idb-keyval', () => import('@/storage/__tests__/memoryIdb'))

beforeEach(() => {
  store.clear()
  localStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  delete window.friendlyConnect
})

function desktopApp() {
  let announce: (version: string) => void = () => {}
  const bridge: DesktopBridge = {
    openToLan: async () => {},
    onUpdateReady: (listener) => {
      announce = listener
      return () => {
        announce = () => {}
      }
    },
    installUpdate: vi.fn(async () => {}),
  }
  window.friendlyConnect = bridge
  return { bridge, downloaded: (version: string) => act(() => announce(version)) }
}

function seedGame(id: string, fields: Partial<GameFile> = {}): void {
  store.set(`game:${id}`, { ...makeGame(), id, title: id, ...fields })
}

function seedSeason(id: string, title: string, gameIds: string[]): void {
  const season: Season = { id, title, createdAt: '2026-01-01T00:00:00Z', gameIds }
  store.set(`season:${id}`, season)
}

function storedSeasons(): Season[] {
  return [...store.entries()]
    .filter(([key]) => key.startsWith('season:'))
    .map(([, value]) => value as Season)
}

/** The card of a game, found by its title. */
async function card(title: string | RegExp): Promise<HTMLElement> {
  const heading = await screen.findByRole('heading', { name: title })
  return heading.closest('article') as HTMLElement
}

function renderMenu(onEdit = vi.fn()) {
  render(<Menu onEdit={onEdit} onPlay={() => {}} />)
  return { onEdit }
}

describe('the library', () => {
  it('shows which version is running', async () => {
    renderMenu()
    expect(await screen.findByText(`Version ${APP_VERSION}`)).toBeDefined()
  })

  it('offers no update in a browser', async () => {
    renderMenu()
    await screen.findByText(`Version ${APP_VERSION}`)
    expect(screen.queryByRole('button', { name: /restart now/i })).toBeNull()
  })

  it('offers a downloaded update, and installs it only when asked', async () => {
    const app = desktopApp()
    renderMenu()
    expect(screen.queryByRole('button', { name: /restart now/i })).toBeNull()

    app.downloaded('1.2.0')
    expect(screen.getByText(/version 1\.2\.0 is ready/i)).toBeDefined()
    expect(app.bridge.installUpdate).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /restart now/i }))
    expect(app.bridge.installUpdate).toHaveBeenCalledOnce()
  })
})

describe('seasons', () => {
  it('lists games as before while there is no season', async () => {
    seedGame('Alpha')
    renderMenu()
    const alpha = await card('Alpha')
    expect(screen.queryByRole('heading', { name: 'Unsorted' })).toBeNull()
    expect(within(alpha).queryByLabelText('Season')).toBeNull()
  })

  it('creates a season, names it, and files a game in it', async () => {
    seedGame('Alpha')
    renderMenu()
    await card('Alpha')

    fireEvent.click(screen.getByRole('button', { name: 'New season' }))
    const field = await screen.findByRole('textbox', { name: 'Season title' })
    expect((field as HTMLInputElement).value).toBe('Season 1')
    fireEvent.change(field, { target: { value: 'Winter league' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    const winter = await screen.findByRole('region', { name: 'Winter league' })
    expect(within(winter).getByText('0 episodes')).toBeDefined()

    const select = within(await card('Alpha')).getByLabelText('Season')
    fireEvent.change(select, { target: { value: storedSeasons()[0]!.id } })

    expect(await within(winter).findByRole('heading', { name: 'Ep. 1 Alpha' })).toBeDefined()
    expect(storedSeasons()[0]).toMatchObject({ title: 'Winter league', gameIds: ['Alpha'] })
  })

  it('lists unfiled games under Unsorted once a season exists', async () => {
    seedGame('Alpha')
    seedGame('Beta')
    seedSeason('s1', 'Spring', ['Alpha'])
    renderMenu()
    const unsorted = await screen.findByRole('region', { name: 'Unsorted' })
    expect(within(unsorted).getByRole('heading', { name: 'Beta' })).toBeDefined()
    const spring = screen.getByRole('region', { name: 'Spring' })
    expect(within(spring).getByRole('heading', { name: 'Ep. 1 Alpha' })).toBeDefined()
  })

  it('folds a season away, and remembers it', async () => {
    seedGame('Alpha')
    seedSeason('s1', 'Spring', ['Alpha'])
    renderMenu()
    const spring = await screen.findByRole('region', { name: 'Spring' })
    fireEvent.click(within(spring).getByRole('button', { name: 'Spring' }))
    expect(screen.queryByRole('heading', { name: /Alpha/ })).toBeNull()

    cleanup()
    renderMenu()
    await screen.findByRole('region', { name: 'Spring' })
    expect(screen.queryByRole('heading', { name: /Alpha/ })).toBeNull()
  })

  it('creates a new episode inside the season and opens it', async () => {
    seedSeason('s1', 'Spring', [])
    const { onEdit } = renderMenu()
    const spring = await screen.findByRole('region', { name: 'Spring' })
    fireEvent.click(within(spring).getByRole('button', { name: 'New episode' }))
    await vi.waitFor(() => expect(onEdit).toHaveBeenCalledOnce())
    expect(storedSeasons()[0]!.gameIds).toEqual([onEdit.mock.calls[0]![0]])
  })

  it('puts a duplicated episode right after its original', async () => {
    seedGame('Alpha')
    seedGame('Beta')
    seedSeason('s1', 'Spring', ['Alpha', 'Beta'])
    renderMenu()
    fireEvent.click(within(await card(/Alpha/)).getByRole('button', { name: 'Duplicate' }))
    const spring = screen.getByRole('region', { name: 'Spring' })
    expect(
      await within(spring).findByRole('heading', { name: 'Ep. 2 Alpha (copy)' }),
    ).toBeDefined()
    expect(within(spring).getByRole('heading', { name: 'Ep. 3 Beta' })).toBeDefined()
  })

  it('deletes a season but keeps its games', async () => {
    seedGame('Alpha')
    seedSeason('s1', 'Spring', ['Alpha'])
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderMenu()
    const spring = await screen.findByRole('region', { name: 'Spring' })
    fireEvent.click(within(spring).getByRole('button', { name: 'Delete season' }))
    await vi.waitFor(() => expect(screen.queryByRole('region', { name: 'Spring' })).toBeNull())
    expect(await screen.findByRole('heading', { name: 'Alpha' })).toBeDefined()
    expect(store.has('game:Alpha')).toBe(true)
  })

  it('offers a season export only when every episode is ready', async () => {
    seedGame('Alpha')
    seedGame('Draft', { title: '' })
    seedSeason('s1', 'Ready', ['Alpha'])
    seedSeason('s2', 'Unfinished', ['Alpha', 'Draft'])
    renderMenu()
    const ready = await screen.findByRole('region', { name: 'Ready' })
    expect(within(ready).getByRole('button', { name: 'Export season' })).toHaveProperty('disabled', false)
    // Alpha is claimed by the first season, so the second holds only the draft.
    const unfinished = screen.getByRole('region', { name: 'Unfinished' })
    expect(within(unfinished).getByRole('button', { name: 'Export season' })).toHaveProperty(
      'disabled',
      true,
    )
  })
})

describe('sort and filters', () => {
  it('searches titles and season names, and clears', async () => {
    seedGame('Alpha')
    seedGame('Beta')
    seedGame('Gamma')
    seedSeason('s1', 'Spring', ['Alpha', 'Beta'])
    renderMenu()
    await card(/Alpha/)

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'beta' } })
    expect(screen.getByText('1 game matches')).toBeDefined()
    // Beta keeps its episode number when Alpha is hidden.
    expect(screen.getByRole('heading', { name: 'Ep. 2 Beta' })).toBeDefined()
    expect(screen.queryByRole('heading', { name: /Alpha/ })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Gamma' })).toBeNull()

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'spring' } })
    expect(screen.getByText('2 games match')).toBeDefined()

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nothing like it' } })
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByRole('heading', { name: 'Gamma' })).toBeDefined()
  })

  it('shows only drafts or only ready games', async () => {
    seedGame('Alpha')
    seedGame('Rough', { rounds: { ...makeGame().rounds, tiebreak: undefined } })
    renderMenu()
    await card('Alpha')
    fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'draft' } })
    expect(screen.getByRole('heading', { name: 'Rough' })).toBeDefined()
    expect(screen.queryByRole('heading', { name: 'Alpha' })).toBeNull()
  })

  it('offers a language filter only when games are in more than one language', async () => {
    seedGame('Alpha')
    renderMenu()
    await card('Alpha')
    expect(screen.queryByLabelText('Questions in')).toBeNull()

    cleanup()
    seedGame('Bonjour', { language: 'fr' })
    renderMenu()
    await card('Bonjour')
    fireEvent.change(screen.getByLabelText('Questions in'), { target: { value: 'fr' } })
    expect(screen.queryByRole('heading', { name: 'Alpha' })).toBeNull()
  })

  it('sorts by title and remembers the choice', async () => {
    seedGame('b', { title: 'Bravo', updatedAt: '2026-05-01T00:00:00Z' })
    seedGame('a', { title: 'Alpha', updatedAt: '2026-01-01T00:00:00Z' })
    renderMenu()
    await card('Alpha')
    const titles = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(titles()).toEqual(['Bravo', 'Alpha'])

    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'title' } })
    expect(titles()).toEqual(['Alpha', 'Bravo'])

    cleanup()
    renderMenu()
    await card('Alpha')
    expect(titles()).toEqual(['Alpha', 'Bravo'])
  })
})
