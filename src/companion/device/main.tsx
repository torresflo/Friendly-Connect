import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { DeviceApp } from './DeviceApp'
import '@/styles/tokens.css'
import './device.css'

/**
 * The team device entry point - a separate document from the host app.
 *
 * Keeping it separate is what lets `ui/App.tsx` go on being true when it says
 * there are no URLs to share and no deep links: the deep link is here, in a
 * page the host app never loads. The phone also never downloads the editor,
 * the schema or the game library.
 */

const root = document.getElementById('root')
if (!root) throw new Error('No #root element in device.html')

createRoot(root).render(
  <StrictMode>
    <DeviceApp />
  </StrictMode>,
)
