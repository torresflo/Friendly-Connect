import { X509Certificate } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:https'
import path from 'node:path'
import sirv from 'sirv'
import { generate } from 'selfsigned'
import { attachRelay, setNicSource } from './relay.mjs'
import { listNics } from './nics.mjs'

/**
 * The app without Vite: the built `dist/` and the companion relay on one HTTPS
 * port. This is what the desktop app (`electron/main.mjs`) runs.
 *
 * It starts on loopback only. Listening on the network is what makes Windows
 * Firewall ask its question, and a host who never connects a phone should
 * never see it - so `openToLan()` is called only when "Connect team devices"
 * is pressed, and moves the same server, on the same port, onto every
 * interface. The address the host window loaded from (127.0.0.1) keeps
 * working throughout, which matters: the game library lives in IndexedDB,
 * and IndexedDB belongs to one exact origin.
 *
 * HTTPS for the same reason `dev:phones` uses it: the phone's Wake Lock only
 * exists in a secure context. The certificate is self-signed and made on first
 * run. Phones tap through a warning once, as they do today; the desktop app
 * trusts it by comparing it with `cert` below, and trusts nothing else.
 */

const LOOPBACK = '127.0.0.1'
const ANY = '0.0.0.0'
const CERT_FILE = 'server-cert.pem'
const KEY_FILE = 'server-key.pem'
/** Renewed when this close to expiring, so it never lapses mid-evening. */
const RENEW_WITHIN_MS = 30 * 24 * 60 * 60 * 1000
const VALID_FOR_YEARS = 5

/**
 * @param {{ root: string, port: number, dataDir: string, log?: (message: string) => void }} options
 *   `root` is the built app, `dataDir` is where the certificate is kept.
 */
export async function startServer({ root, port, dataDir, log }) {
  const note = log ?? (() => {})
  const tls = await loadOrCreateCertificate(dataDir, note)

  const serve = sirv(root, {
    etag: true,
    // An update swaps every file in place under the same names, so nothing
    // may be reused without asking. Revalidating against a local disk is free.
    setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache'),
    onNoMatch: (_req, res) => {
      res.statusCode = 404
      res.end()
    },
  })

  const server = createServer({ cert: tls.cert, key: tls.key }, (req, res) => serve(req, res))

  setNicSource(listNics)
  const relay = attachRelay(server, { log: (message) => note(`companion  ${message}`) })

  await listen(server, port, LOOPBACK)
  let onLan = false
  note(`serving ${root} on https://${LOOPBACK}:${port}`)

  return {
    url: `https://${LOOPBACK}:${port}/`,
    origin: `https://${LOOPBACK}:${port}`,
    /** PEM. The only certificate the desktop app accepts for its own pages. */
    cert: tls.cert,

    /**
     * Moves the server from loopback onto every interface. Idempotent. If the
     * port cannot be had on the network, it goes back to loopback - the host
     * window keeps working - and the error is rethrown for the caller to show.
     */
    async openToLan() {
      if (onLan) return
      // `close()` only stops accepting: connections already open (the host
      // window's, its relay socket) carry on, and the port is free at once.
      server.close()
      try {
        await listen(server, port, ANY)
      } catch (error) {
        await listen(server, port, LOOPBACK)
        throw error
      }
      onLan = true
      note(`open to the network on port ${port}`)
    },

    close() {
      relay.close()
      server.close()
      server.closeAllConnections()
    },
  }
}

function listen(server, port, host) {
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.off('listening', onListening)
      reject(error)
    }
    const onListening = () => {
      server.off('error', onError)
      resolve()
    }
    server.once('error', onError)
    server.once('listening', onListening)
    server.listen(port, host)
  })
}

async function loadOrCreateCertificate(dataDir, note) {
  const certPath = path.join(dataDir, CERT_FILE)
  const keyPath = path.join(dataDir, KEY_FILE)

  try {
    const cert = readFileSync(certPath, 'utf8')
    const key = readFileSync(keyPath, 'utf8')
    const expires = Date.parse(new X509Certificate(cert).validTo)
    if (expires - Date.now() > RENEW_WITHIN_MS) return { cert, key }
  } catch {
    // Missing, unreadable or not a certificate: make a new one.
  }

  const now = new Date()
  const until = new Date(now)
  until.setFullYear(until.getFullYear() + VALID_FOR_YEARS)

  const made = await generate([{ name: 'commonName', value: 'Friendly Connect' }], {
    algorithm: 'sha256',
    keySize: 2048,
    notBeforeDate: now,
    notAfterDate: until,
    extensions: [
      { name: 'basicConstraints', cA: false },
      { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
      { name: 'extKeyUsage', serverAuth: true },
      {
        name: 'subjectAltName',
        altNames: [
          { type: 2, value: 'localhost' },
          { type: 7, ip: LOOPBACK },
        ],
      },
    ],
  })

  mkdirSync(dataDir, { recursive: true })
  writeFileSync(certPath, made.cert)
  writeFileSync(keyPath, made.private)
  note('made a new certificate')
  return { cert: made.cert, key: made.private }
}
