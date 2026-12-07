// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Menu } from '../routes/Menu'
import { APP_VERSION } from '@/version'
import type { DesktopBridge } from '@/desktop'

/**
 * The library is where the desktop app offers an update, and the only place:
 * a match is never interrupted. jsdom has no IndexedDB, so the library itself
 * is stubbed.
 */
vi.mock('@/storage/library', () => ({
  saveGame: vi.fn(async (game) => game),
  listGames: vi.fn(async () => []),
  loadGame: vi.fn(async () => null),
  deleteGame: vi.fn(async () => {}),
  seedSampleGame: vi.fn(async () => {}),
}))

afterEach(() => {
  cleanup()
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

describe('the library', () => {
  it('shows which version is running', async () => {
    render(<Menu onEdit={() => {}} onPlay={() => {}} />)
    expect(await screen.findByText(`Version ${APP_VERSION}`)).toBeDefined()
  })

  it('offers no update in a browser', async () => {
    render(<Menu onEdit={() => {}} onPlay={() => {}} />)
    await screen.findByText(`Version ${APP_VERSION}`)
    expect(screen.queryByRole('button', { name: /restart now/i })).toBeNull()
  })

  it('offers a downloaded update, and installs it only when asked', async () => {
    const app = desktopApp()
    render(<Menu onEdit={() => {}} onPlay={() => {}} />)
    expect(screen.queryByRole('button', { name: /restart now/i })).toBeNull()

    app.downloaded('1.2.0')
    expect(screen.getByText(/version 1\.2\.0 is ready/i)).toBeDefined()
    expect(app.bridge.installUpdate).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /restart now/i }))
    expect(app.bridge.installUpdate).toHaveBeenCalledOnce()
  })
})
