import { attachRelay, setNicSource } from './relay.mjs'
import { listNics } from './nics.mjs'

/**
 * Serves the companion relay from Vite's own port, in both `vite dev` and
 * `vite preview`.
 *
 * Neither hook fires during `vite build` or under vitest, so the plugin is
 * inert everywhere it should be - there is no `apply` to keep in sync.
 */
export function companionRelay({ path = '/__companion', quiet = false } = {}) {
  setNicSource(listNics)

  const attach = (server) => {
    if (!server.httpServer) return // middleware mode; nothing to upgrade
    const relay = attachRelay(server.httpServer, {
      path,
      log: quiet ? undefined : (message) => server.config.logger.info(`  companion  ${message}`),
    })
    server.httpServer.once('close', () => relay.close())
  }

  return {
    name: 'companion-relay',
    configureServer: attach,
    configurePreviewServer: attach,
  }
}
