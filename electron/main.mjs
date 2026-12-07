import { app, BrowserWindow, dialog, ipcMain, Menu, screen, session, shell } from 'electron'
import electronUpdater from 'electron-updater'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer } from '../server/standalone.mjs'
import { message } from './messages.mjs'

/**
 * The desktop app: a window around `server/standalone.mjs`.
 *
 * Nothing here knows the rules. It starts the server, opens the host console
 * on it, places the player window when the console asks for one, opens the
 * server to the network when the console asks for phones, and fetches updates.
 * Everything else is the same web app `npm run dev` serves.
 */

/**
 * Fixed for good: the game library is IndexedDB, and IndexedDB belongs to one
 * exact origin, port included. A different port would be an empty library.
 * If it is taken, say so - never quietly pick another.
 */
const PORT = 47823

const here = path.dirname(fileURLToPath(import.meta.url))

// A development run keeps its own library, so trying a build never touches the
// games in the installed app (they share the origin, not the profile).
if (!app.isPackaged) {
  app.setPath('userData', `${app.getPath('userData')} (dev)`)
}

/** @type {BrowserWindow | null} */
let host = null
/** @type {Awaited<ReturnType<typeof startServer>> | null} */
let server = null
/** The version downloaded and waiting to be installed, if any. */
let pendingUpdate = null

if (!app.requestSingleInstanceLock()) {
  // A second launch would fight the first for the port. Hand over and leave.
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!host) return
    if (host.isMinimized()) host.restore()
    host.focus()
  })
  app.whenReady().then(boot)
}

async function boot() {
  try {
    server = await startServer({
      root: path.join(app.getAppPath(), 'dist'),
      port: PORT,
      dataDir: app.getPath('userData'),
      log: app.isPackaged ? undefined : (line) => console.log(`  ${line}`),
    })
  } catch (error) {
    const busy = error && error.code === 'EADDRINUSE'
    dialog.showErrorBox(
      message('startFailed.title'),
      busy ? message('startFailed.portBusy', { port: PORT }) : String(error),
    )
    app.quit()
    return
  }

  trustOwnCertificate(server)

  handle('open-to-lan', () => server.openToLan())
  handle('update-pending', () => pendingUpdate)
  handle('install-update', () => {
    // Silent, and relaunched afterwards: the wizard was for the first install.
    if (pendingUpdate) electronUpdater.autoUpdater.quitAndInstall(true, true)
  })

  // Friends get no menu bar; a development run keeps the default one, which is
  // where the developer tools are.
  if (app.isPackaged) Menu.setApplicationMenu(null)

  host = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    webPreferences: {
      preload: path.join(here, 'preload.cjs'),
    },
  })
  host.once('ready-to-show', () => {
    host.maximize()
    host.show()
  })
  guardNavigation(host)
  // The console is the match. Closing it ends the evening, player window too.
  host.on('closed', () => {
    host = null
    app.quit()
  })
  host.loadURL(server.url)

  checkForUpdates()
}

/** IPC for our own pages only - never a page that got in some other way. */
function handle(channel, run) {
  ipcMain.handle(channel, (event) => {
    if (!fromOurPage(event.senderFrame?.url)) throw new Error('refused')
    return run()
  })
}

/**
 * Updates come from the repository's GitHub Releases (drafts are invisible to
 * it, which is what makes a draft a safe place to test an installer). The
 * download happens in the background; the library offers a restart, and an
 * update nobody restarts for is installed when the app closes. A match is
 * never interrupted: the offer lives on the library screen only.
 *
 * Any failure - offline, no release yet, GitHub rate-limiting - is silence.
 * The next launch tries again.
 */
function checkForUpdates() {
  if (!app.isPackaged) return
  const { autoUpdater } = electronUpdater
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('update-downloaded', (info) => {
    pendingUpdate = info.version
    host?.webContents.send('update-ready', info.version)
  })
  autoUpdater.on('error', () => {})
  autoUpdater.checkForUpdates().catch(() => {})
}

app.on('will-quit', () => {
  server?.close()
})

/**
 * The server's certificate is self-signed, so Chromium would refuse it. Accept
 * it - for our own address, and only when it is byte for byte the certificate
 * the server was started with. Every other certificate gets Chromium's own
 * verdict (-3).
 */
function trustOwnCertificate(running) {
  const ours = normalisePem(running.cert)
  session.defaultSession.setCertificateVerifyProc((request, callback) => {
    const mine = request.hostname === '127.0.0.1' && normalisePem(request.certificate.data) === ours
    callback(mine ? 0 : -3)
  })
}

function normalisePem(pem) {
  return pem.replace(/\s+/g, '')
}

function fromOurPage(url) {
  if (!url || !server) return false
  try {
    return new URL(url).origin === server.origin
  } catch {
    return false
  }
}

/**
 * Our pages stay in the app; anything else (a link in a README, say) opens in
 * the user's browser rather than turning a game window into one.
 */
function guardNavigation(window) {
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (fromOurPage(url)) {
      const isPlayer = new URL(url).pathname === '/player.html'
      return {
        action: 'allow',
        overrideBrowserWindowOptions: isPlayer ? playerWindowOptions(window) : { autoHideMenuBar: true },
      }
    }
    openOutside(url)
    return { action: 'deny' }
  })

  window.webContents.on('will-navigate', (event, url) => {
    if (fromOurPage(url)) return
    event.preventDefault()
    openOutside(url)
  })
}

function openOutside(url) {
  if (/^https?:\/\//i.test(url)) shell.openExternal(url)
}

/**
 * The player window goes full screen on another display when there is one -
 * the projector, almost always - so nobody has to drag it there. With one
 * display it opens as an ordinary window beside the console.
 */
function playerWindowOptions(opener) {
  const consoleDisplay = screen.getDisplayMatching(opener.getBounds())
  const projector = screen.getAllDisplays().find((display) => display.id !== consoleDisplay.id)
  if (!projector) {
    return { width: 1280, height: 720, autoHideMenuBar: true }
  }
  const { x, y, width, height } = projector.bounds
  return { x, y, width, height, fullscreen: true, autoHideMenuBar: true }
}
