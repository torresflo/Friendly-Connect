import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { PlayerScreen } from './PlayerScreen'
import '@/styles/tokens.css'
import '@/styles/app.css'

/**
 * The player screen's entry point - a separate document from the host app, the
 * way the team device is.
 *
 * Separate because it has to be its own window: the host drags it onto the
 * projector and leaves it there. It shares the app's stylesheets, because it is
 * the same board, but it loads no editor, no library and no reducer.
 */

const root = document.getElementById('root')
if (!root) throw new Error('No #root element in player.html')

createRoot(root).render(
  <StrictMode>
    <PlayerScreen />
  </StrictMode>,
)
