import { describe, expect, it } from 'vitest'
import { joinOrigins, joinUrl, relayUrl, type BrowserLocation } from '../lan'

const onLocalhost: BrowserLocation = { protocol: 'https:', hostname: 'localhost', port: '5173' }
const onLan: BrowserLocation = { protocol: 'https:', hostname: '192.168.1.14', port: '5173' }

describe('joinOrigins', () => {
  it('puts the window\'s own origin first when it is already a LAN address', () => {
    const origins = joinOrigins(onLan, [{ name: 'Wi-Fi', address: '192.168.1.14' }])
    expect(origins[0]).toEqual({
      label: 'This window',
      origin: 'https://192.168.1.14:5173',
      score: 100,
    })
    // The NIC is the same address, so it is not offered twice.
    expect(origins).toHaveLength(1)
  })

  it('offers only the nics when the host is on localhost', () => {
    const origins = joinOrigins(onLocalhost, [{ name: 'Wi-Fi', address: '192.168.1.14' }])
    expect(origins.map((o) => o.label)).toEqual(['Wi-Fi'])
    expect(origins[0]?.origin).toBe('https://192.168.1.14:5173')
  })

  it('ranks a real network above Docker and virtual adapters', () => {
    const origins = joinOrigins(onLocalhost, [
      { name: 'vEthernet (WSL)', address: '172.20.96.1' },
      { name: 'Docker', address: '172.17.0.1' },
      { name: 'Wi-Fi', address: '192.168.1.14' },
      { name: 'Ethernet', address: '10.0.0.5' },
    ])
    expect(origins.map((o) => o.label)).toEqual(['Wi-Fi', 'Ethernet', 'vEthernet (WSL)', 'Docker'])
  })

  it('demotes a virtual adapter even on an otherwise good address', () => {
    const origins = joinOrigins(onLocalhost, [
      { name: 'vEthernet (Default Switch)', address: '192.168.99.1' },
      { name: 'Wi-Fi', address: '192.168.1.14' },
    ])
    expect(origins[0]?.label).toBe('Wi-Fi')
  })

  it('ranks the house Wi-Fi above a live VPN tunnel', () => {
    // These are the interfaces this project's own dev machine reports with
    // OpenVPN up. On the address alone both score 60 and the VPN sorts first,
    // which would put an unreachable 10.8.x.x address in the QR code.
    const origins = joinOrigins(onLocalhost, [
      { name: 'OpenVPN TAP-Windows6', address: '10.8.1.90' },
      { name: 'Wi-Fi', address: '192.168.1.14' },
    ])
    expect(origins[0]).toMatchObject({ label: 'Wi-Fi', origin: 'https://192.168.1.14:5173' })
  })

  it('demotes VPN tunnels by name, whatever the vendor calls them', () => {
    for (const name of [
      'OpenVPN TAP-Windows6',
      'NordVPN',
      'WireGuard Tunnel',
      'Cisco AnyConnect Adapter',
      'PANGP Virtual Ethernet',
    ]) {
      const origins = joinOrigins(onLocalhost, [
        { name, address: '10.8.1.90' },
        { name: 'Ethernet', address: '10.0.0.5' },
      ])
      expect(origins[0]?.label, `${name} outranked a real network`).toBe('Ethernet')
    }
  })

  it('keeps a genuine 172.16-31 network well above the Docker bridges', () => {
    const origins = joinOrigins(onLocalhost, [
      { name: 'Docker', address: '172.17.0.1' },
      { name: 'Office', address: '172.20.5.9' },
    ])
    expect(origins.map((o) => o.label)).toEqual(['Office', 'Docker'])
  })

  it('is stable between equal scores rather than reshuffling', () => {
    const nics = [
      { name: 'Ethernet 2', address: '192.168.1.20' },
      { name: 'Wi-Fi', address: '192.168.1.14' },
    ]
    const first = joinOrigins(onLocalhost, nics).map((o) => o.label)
    const again = joinOrigins(onLocalhost, nics).map((o) => o.label)
    expect(first).toEqual(['Ethernet 2', 'Wi-Fi'])
    expect(again).toEqual(first)
  })

  it('never produces a loopback join target', () => {
    const origins = joinOrigins(onLocalhost, [])
    expect(origins).toEqual([])
  })

  it('carries the page\'s own scheme and port, never the relay\'s', () => {
    const plain: BrowserLocation = { protocol: 'http:', hostname: 'localhost', port: '4000' }
    const origins = joinOrigins(plain, [{ name: 'Wi-Fi', address: '192.168.1.14' }])
    expect(origins[0]?.origin).toBe('http://192.168.1.14:4000')
  })

  it('omits the port when the page is served from the default one', () => {
    const noPort: BrowserLocation = { protocol: 'https:', hostname: 'localhost', port: '' }
    const origins = joinOrigins(noPort, [{ name: 'Wi-Fi', address: '192.168.1.14' }])
    expect(origins[0]?.origin).toBe('https://192.168.1.14')
  })
})

describe('joinUrl', () => {
  it('points at the device entry and carries the claim in the hash', () => {
    expect(joinUrl('https://192.168.1.14:5173', 'K7QX', 1)).toBe(
      'https://192.168.1.14:5173/device.html#K7QX-1',
    )
  })
})

describe('relayUrl', () => {
  it('upgrades to wss on a secure page so one certificate covers both', () => {
    expect(relayUrl(onLan, '/__companion')).toBe('wss://192.168.1.14:5173/__companion')
  })

  it('stays on ws for a plain page', () => {
    expect(relayUrl({ protocol: 'http:', hostname: 'localhost', port: '5173' }, '/__companion'))
      .toBe('ws://localhost:5173/__companion')
  })
})
