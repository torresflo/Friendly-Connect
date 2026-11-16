import { t } from '@/i18n'
import { formatJoinHash, type Nic, type Slot } from './protocol'

/**
 * Working out which URL to put in the QR code.
 *
 * A browser cannot enumerate its own network interfaces, so the relay ships
 * the raw list and the ranking happens here - where it needs the page's own
 * protocol and port to build a URL anyway, and where it can be unit-tested.
 *
 * Usually there is nothing to decide: if the host opened the app at
 * `https://192.168.1.14:5173`, that origin is reachable from the phone by
 * definition, because it is how the host got here. The NIC list only matters
 * when the host is sitting on localhost.
 */

export type JoinOrigin = {
  /** What the host sees in the picker: 'This window', 'Wi-Fi', 'vEthernet (WSL)'. */
  label: string
  origin: string
  score: number
}

export type BrowserLocation = {
  protocol: string
  hostname: string
  port: string
}

/**
 * Adapters that are almost never the way a phone in the room reaches this
 * machine: virtual switches, and VPN tunnels.
 *
 * The VPN case is not hypothetical - a machine with OpenVPN up reports a
 * `10.8.x.x` address that scores exactly as well as the house Wi-Fi on the
 * address alone, and often sorts ahead of it. A phone on the sofa cannot
 * reach it. The interface *name* is the only thing that tells them apart.
 */
const VIRTUAL_ADAPTER =
  /vEthernet|WSL|Hyper-V|VMware|VirtualBox|Loopback|Bluetooth|Npcap|Radmin|VPN|TAP-|TUN|WireGuard|AnyConnect|Fortinet|PANGP|Juniper|Tailscale|ZeroTier|WAN Miniport/i

function isLoopback(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1'
}

function scoreAddress(address: string, name: string): number {
  if (VIRTUAL_ADAPTER.test(name)) return 5
  // Docker's default bridges. Real 172.16-31 networks exist, so the demotion is
  // aimed at .17 and .18 specifically rather than the whole private range.
  if (address.startsWith('172.17.') || address.startsWith('172.18.')) return 5
  if (address.startsWith('192.168.') || address.startsWith('10.')) return 60
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(address)) return 40
  return 20
}

function originFor(loc: BrowserLocation, hostname: string): string {
  const port = loc.port ? `:${loc.port}` : ''
  return `${loc.protocol}//${hostname}${port}`
}

/**
 * Every origin a phone might reach this machine on, best first.
 *
 * The protocol and port always come from `location`, never from the relay, so
 * an `https` page can only ever produce `https` join URLs.
 */
export function joinOrigins(loc: BrowserLocation, nics: Nic[]): JoinOrigin[] {
  const found: JoinOrigin[] = []

  // The window's own origin, when it is not loopback. Nothing beats the address
  // that demonstrably already works.
  if (!isLoopback(loc.hostname)) {
    found.push({ label: t('companion.thisWindow'), origin: originFor(loc, loc.hostname), score: 100 })
  }

  for (const nic of nics) {
    const origin = originFor(loc, nic.address)
    if (found.some((entry) => entry.origin === origin)) continue
    found.push({ label: nic.name, origin, score: scoreAddress(nic.address, nic.name) })
  }

  // Stable within a score so the picker does not reshuffle between renders.
  return found
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => b.entry.score - a.entry.score || a.index - b.index)
    .map(({ entry }) => entry)
}

/** The URL the QR encodes. The hash is the team claim. */
export function joinUrl(origin: string, room: string, slot: Slot): string {
  return `${origin}/device.html#${formatJoinHash(room, slot)}`
}

/** The relay's socket URL for this page - same origin, so one cert covers both. */
export function relayUrl(loc: BrowserLocation, path: string): string {
  const scheme = loc.protocol === 'https:' ? 'wss:' : 'ws:'
  const port = loc.port ? `:${loc.port}` : ''
  return `${scheme}//${loc.hostname}${port}${path}`
}
