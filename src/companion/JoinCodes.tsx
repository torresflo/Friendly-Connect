import type { TeamIndex } from '@/engine/machine/types'
import { t } from '@/i18n'
import { joinUrl } from './lan'
import { QrCode } from './QrCode'
import styles from './JoinCodes.module.css'

/**
 * The join codes, blown up for the room.
 *
 * `CompanionPanel` is the host's copy of this: small, next to the buttons that
 * turn devices on and off. This one goes on the projector while the match is
 * being set up, so a team scans from its own table rather than four people
 * leaning over the host's laptop. Nothing here is interactive - it is on the
 * screen nobody can reach.
 *
 * It renders only while the host has devices running: `join` arrives on the
 * channel envelope and is null until then, which is what keeps a phone-free
 * match from ever showing a code.
 */
export function JoinCodes({
  room,
  origin,
  teamNames,
}: {
  room: string
  origin: string
  teamNames: [string, string]
}) {
  return (
    <div className={styles.codes}>
      <p className="eyebrow">{t('companion.scan')}</p>

      <div className={styles.teams}>
        {([0, 1] as TeamIndex[]).map((slot) => (
          <div key={slot} className={styles.team} data-side={slot === 0 ? 'a' : 'b'}>
            <p className={styles.name}>{teamNames[slot]}</p>
            <QrCode
              className={styles.qr}
              value={joinUrl(origin, room, slot)}
              title={t('companion.joinLink', { team: teamNames[slot] })}
            />
          </div>
        ))}
      </div>

      <p className={styles.room}>
        {t('companion.room')} <strong>{room}</strong>
      </p>
    </div>
  )
}
