import { t } from '@/i18n'
import type { DeviceView } from '../view'
import { ScoreLine } from './ScoreLine'
import styles from './Waiting.module.css'

/** Every screen where the team has nothing to do but read something. */
export function Waiting({
  title,
  detail,
  retrying,
  scores,
}: {
  title: string
  detail: string
  retrying?: boolean
  scores?: DeviceView
}) {
  return (
    <div className={styles.waiting}>
      {scores && <ScoreLine view={scores} />}
      <div className={styles.middle}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.detail}>{detail}</p>
        {retrying && (
          <p className={styles.retrying} role="status">
            <span className={styles.pulse} aria-hidden="true" />
            {t('device.reconnecting')}
          </p>
        )}
      </div>
    </div>
  )
}
