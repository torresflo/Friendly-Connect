import type { TeamIndex } from '@/engine/machine/types'
import { t } from '@/i18n'
import { joinUrl } from './lan'
import { QrCode } from './QrCode'
import type { Companions } from './useCompanions'
import styles from './CompanionPanel.module.css'

/** What `server/relay.mjs` will let onto one team. Shown, not enforced, here. */
const MAX_DEVICES_PER_TEAM = 3

/**
 * The host's side of connecting phones: a button, then two QR codes.
 *
 * Nothing here runs until the host presses "Connect team devices". A match
 * hosted without phones opens no socket at all, which is what keeps this
 * feature genuinely optional rather than merely well-behaved.
 *
 * A code stays up for the whole of setup rather than being swapped for a plate
 * once a phone arrives - it is how the second and third teammate join, so it
 * has to outlive the first.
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
            <h2 className={styles.title}>{t('companion.title')}</h2>
            <p className="faint">{t('companion.optional')}</p>
          </div>
          <button type="button" className="btn" onClick={companions.start}>
            {t('companion.connect')}
          </button>
        </div>
        {note && <p className={styles.note}>{note}</p>}
      </div>
    )
  }

  if (status === 'connecting') {
    return (
      <div className={`panel ${styles.panel}`}>
        <h2 className={styles.title}>{t('companion.title')}</h2>
        <p className="faint">{t('companion.starting')}</p>
      </div>
    )
  }

  return (
    <div className={`panel ${styles.panel}`}>
      <div className={styles.head}>
        <div>
          <h2 className={styles.title}>{t('companion.title')}</h2>
          <p className="faint">{t('companion.help', { max: MAX_DEVICES_PER_TEAM })}</p>
        </div>
        <button type="button" className="btn btn--ghost" onClick={companions.stop}>
          {t('companion.off')}
        </button>
      </div>

      {status === 'lost' && (
        <p className={styles.note} role="status">
          {t('companion.lost')}
        </p>
      )}

      <div className={styles.teams}>
        {([0, 1] as TeamIndex[]).map((slot) => (
          <TeamSlot
            key={slot}
            slot={slot}
            name={teamNames[slot] || (slot === 0 ? t('setup.teamA') : t('setup.teamB'))}
            count={devices[slot].length}
            url={room && origin ? joinUrl(origin, room, slot) : null}
          />
        ))}
      </div>

      <div className={styles.footer}>
        {room && (
          <p className={styles.code}>
            {t('companion.room')} <strong>{room}</strong>
          </p>
        )}
        {/* Only worth a picker when there is genuinely a choice to make. */}
        {origins.length > 1 && (
          <label className={styles.picker}>
            <span className="faint">{t('companion.network')}</span>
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
  count,
  url,
}: {
  slot: TeamIndex
  name: string
  count: number
  url: string | null
}) {
  return (
    <div className={styles.team} data-side={slot === 0 ? 'a' : 'b'}>
      <div className={styles.teamHead}>
        <span className={styles.dot} data-on={count > 0 || undefined} aria-hidden="true" />
        <span className={styles.teamName}>{name}</span>
      </div>

      <p className={styles.connected} role="status" data-on={count > 0 || undefined}>
        {phoneCount(count)}
      </p>

      {url ? (
        <QrCode className={styles.qr} value={url} title={t('companion.joinCode', { team: name })} />
      ) : (
        <p className="faint">{t('companion.waitingRoom')}</p>
      )}

      {/* The URL doubles as the fallback when a camera will not cooperate. */}
      {url && <p className={styles.url}>{url}</p>}
    </div>
  )
}

function phoneCount(count: number): string {
  if (count === 0) return t('companion.noPhones')
  const phones = t('companion.phones', { count })
  return count >= MAX_DEVICES_PER_TEAM ? `${phones} — ${t('companion.full')}` : phones
}
