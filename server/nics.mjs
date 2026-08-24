import { networkInterfaces } from 'node:os'

/**
 * Every non-loopback IPv4 address this machine has, unranked.
 *
 * Ranking deliberately happens in the browser (`src/companion/lan.ts`) rather
 * than here: it needs the page's own protocol and port to build a URL, and it
 * is worth unit-testing, which a `.mjs` file outside `tsconfig` is not.
 */
export function listNics() {
  const found = []
  const groups = networkInterfaces()
  for (const name of Object.keys(groups)) {
    for (const entry of groups[name] ?? []) {
      // Node 18+ reports `family` as the number 4; older shapes used 'IPv4'.
      const isV4 = entry.family === 'IPv4' || entry.family === 4
      if (!isV4 || entry.internal) continue
      found.push({ name, address: entry.address })
    }
  }
  return found
}
