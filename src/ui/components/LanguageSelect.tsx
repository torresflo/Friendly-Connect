import { LANGS, setLang, t, useLang, type Lang, type MessageKey } from '@/i18n'
import styles from './LanguageSelect.module.css'

/**
 * The interface language picker. It lives in the library and the editor and
 * nowhere in play: every screen of a match (host, player window, phones) takes
 * its language from this choice when the match opens, so it is settled before
 * play and never changes during one.
 */
export function LanguageSelect() {
  const lang = useLang()

  return (
    <label className={styles.lang}>
      <span className="faint">{t('lang.label')}</span>
      <select
        className="input"
        value={lang}
        onChange={(event) => setLang(event.target.value as Lang)}
      >
        {LANGS.map((code) => (
          <option key={code} value={code}>
            {t(`lang.${code}` as MessageKey)}
          </option>
        ))}
      </select>
    </label>
  )
}
