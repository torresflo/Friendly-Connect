import { useCallback, useEffect, useState } from 'react'
import type { GameFile } from '@/engine/schema'
import { useLang } from '@/i18n'
import { loadGame, seedSampleGame } from '@/storage/library'
import { Menu } from './routes/Menu'
import { Editor } from './routes/Editor'
import { Host } from './routes/Host'

/**
 * Three screens, one piece of state. A router would buy nothing here - there
 * are no URLs to share and no deep links, and a match must not survive a
 * back button.
 */
type Route =
  | { name: 'menu' }
  | { name: 'edit'; game: GameFile }
  | { name: 'play'; game: GameFile }

export function App() {
  const [route, setRoute] = useState<Route>({ name: 'menu' })
  const [ready, setReady] = useState(false)
  // Re-renders the whole tree when the language changes; see `src/i18n`.
  const lang = useLang()

  useEffect(() => {
    seedSampleGame().finally(() => setReady(true))
  }, [])

  const goMenu = useCallback(() => setRoute({ name: 'menu' }), [])

  const openEditor = useCallback(async (id: string) => {
    const game = await loadGame(id)
    if (game) setRoute({ name: 'edit', game })
  }, [])

  const openPlay = useCallback(async (id: string) => {
    const game = await loadGame(id)
    if (game) setRoute({ name: 'play', game })
  }, [])

  if (!ready) {
    return <div className="app" lang={lang} />
  }

  return (
    <div className="app" lang={lang}>
      {route.name === 'menu' && <Menu onEdit={openEditor} onPlay={openPlay} />}
      {route.name === 'edit' && <Editor initialGame={route.game} onExit={goMenu} />}
      {/* Playing a match opens a second window for the room; this one is the
          host's console. See src/player. */}
      {route.name === 'play' && <Host game={route.game} onExit={goMenu} />}
    </div>
  )
}
