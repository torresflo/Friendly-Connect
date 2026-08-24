import type { TeamIndex } from '@/engine/machine/types'
import { joinUrl } from './lan'
import { QrCode } from './QrCode'
import type { Companions } from './useCompanions'
import styles from './CompanionPanel.module.css'

/**
 * The host's side of connecting phones: a button, then two QR codes.
 *
 * Nothing here runs until the host presses "Connect team devices". A match
 * hosted without phones opens no socket at all, which is what keeps this
 * feature genuinely optional rather than merely well-behaved.
 */
export function CompanionPanel({
  companions,
  teamNames,
}: {
  companions: Companions
  teamNames: [string, string]
}) {
  const { status, note, room, origin, origins, devices } = companions

  if (status === 'off') {
    return (
      <div className={`panel ${styles.panel}`}>
        <div className={styles.head}>
          <div>
            <h2 className={styles.title}>Team devices</h2>
            <p className="faint">
              Optional. Each team can buzz and play the wall from their own phone.
            </p>
          </div>
          <button type="button" className="btn" onClick={companions.start}>
            Connect team devices
          </button>
        </div>
        {note && <p className={styles.note}>{note}</p>}
      </div>
    )
  }

  if (status === 'connecting') {
    return (
      <div className={`panel ${styles.panel}`}>
        <h2 className={styles.title}>Team devices</h2>
        <p className="faint">Starting up…</p>
      </div>
    )
  }

  return (
    <div className={`panel ${styles.panel}`}>
      <div className={styles.head}>
        <div>
          <h2 className={styles.title}>Team devices</h2>
          <p className="faint">
            Each team scans their own code. Re-scanning moves a team to a different phone.
          </p>
        </div>
        <button type="button" className="btn btn--ghost" onClick={companions.stop}>
          Turn off
        </button>
      </div>

      {status === 'lost' && (
        <p className={styles.note} role="status">
          Lost the connection to the relay. Trying again…
        </p>
      )}

      <div className={styles.teams}>
        {([0, 1] as TeamIndex[]).map((slot) => (
          <TeamSlot
            key={slot}
            slot={slot}
            name={teamNames[slot] || `Team ${slot === 0 ? 'A' : 'B'}`}
            connected={devices[slot] !== null}
            url={room && origin ? joinUrl(origin, room, slot) : null}
          />
        ))}
      </div>

      <div className={styles.footer}>
        {room && (
          <p className={styles.code}>
            Room <strong>{room}</strong>
          </p>
        )}
        {/* Only worth a picker when there is genuinely a choice to make. */}
        {origins.length > 1 && (
          <label className={styles.picker}>
            <span className="faint">Different network?</span>
            <select
              className="input"
              value={origin ?? ''}
              onChange={(event) => companions.setOrigin(event.target.value)}
            >
              {origins.map((entry) => (
                <option key={entry.origin} value={entry.origin}>
                  {entry.label} — {entry.origin}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </div>
  )
}

function TeamSlot({
  slot,
  name,
  connected,
  url,
}: {
  slot: TeamIndex
  name: string
  connected: boolean
  url: string | null
}) {
  return (
    <div className={styles.team} data-side={slot === 0 ? 'a' : 'b'}>
      <div className={styles.teamHead}>
        <span
          className={styles.dot}
          data-on={connected || undefined}
          aria-hidden="true"
        />
        <span className={styles.teamName}>{name}</span>
      </div>

      {connected ? (
        <p className={styles.connected} role="status">
          Phone connected
        </p>
      ) : url ? (
        <QrCode className={styles.qr} value={url} title={`Join code for ${name}`} />
      ) : (
        <p className="faint">Waiting for a room…</p>
      )}

      {/* The URL doubles as the fallback when a camera will not cooperate. */}
      {url && <p className={styles.url}>{url}</p>}
    </div>
  )
}
