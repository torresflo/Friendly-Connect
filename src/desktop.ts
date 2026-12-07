/**
 * The desktop app's additions to the page, set by `electron/preload.cjs`.
 *
 * Absent in a browser - `npm run dev`, tests - and every caller treats
 * absence as "do what the browser version does". Nothing may require it.
 */
export type DesktopBridge = {
  /**
   * Lets phones reach this machine. The desktop server listens only on
   * loopback until this is called, because listening on the network is what
   * makes Windows Firewall ask - and a host who never uses phones should
   * never be asked. Rejects if the port cannot be opened to the network.
   */
  openToLan(): Promise<void>
  /**
   * Called with the version once an update has downloaded - at once if it
   * already had when this subscribes. Returns an unsubscribe function.
   */
  onUpdateReady(listener: (version: string) => void): () => void
  /** Quits, installs the downloaded update and relaunches. */
  installUpdate(): Promise<void>
}

declare global {
  interface Window {
    friendlyConnect?: DesktopBridge
  }
}

export function desktop(): DesktopBridge | null {
  return typeof window !== 'undefined' ? (window.friendlyConnect ?? null) : null
}
