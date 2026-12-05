import { GAME_LANGUAGES, type GameFile, type GameLanguage } from '@/engine/schema'
import { locale, t, type MessageKey } from '@/i18n'
import type { UpdateFn } from '../routes/Editor'
import styles from './edit.module.css'

export function GameInfo({ game, update }: { game: GameFile; update: UpdateFn }) {
  return (
    <div className={styles.section}>
      <header className={styles.sectionHead}>
        <h2>{t('editor.info.title')}</h2>
        <p className="muted">
          {t('editor.info.help')}
        </p>
      </header>

      <div className={`panel ${styles.card} ${styles.infoCard}`}>
        <div className="field">
          <label htmlFor="game-title">{t('editor.info.gameTitle')}</label>
          <input
            id="game-title"
            className="input"
            value={game.title}
            placeholder={t('editor.info.gameTitle.placeholder')}
            onChange={(event) =>
              update((draft) => {
                draft.title = event.target.value
              })
            }
          />
        </div>

        <div className="field">
          <label htmlFor="game-author">{t('editor.info.author')}</label>
          <input
            id="game-author"
            className="input"
            value={game.author ?? ''}
            placeholder={t('editor.info.author.placeholder')}
            onChange={(event) =>
              update((draft) => {
                draft.author = event.target.value || undefined
              })
            }
          />
        </div>

        <div className="field">
          <label htmlFor="game-language">{t('editor.info.language')}</label>
          <select
            id="game-language"
            className="input"
            value={game.language ?? 'en'}
            onChange={(event) =>
              update((draft) => {
                draft.language = event.target.value as GameLanguage
              })
            }
          >
            {GAME_LANGUAGES.map((code) => (
              <option key={code} value={code}>
                {t(`lang.${code}` as MessageKey)}
              </option>
            ))}
          </select>
          <p className="faint">{t('editor.info.language.help')}</p>
        </div>

        <dl className={styles.meta}>
          <div>
            <dt>{t('editor.info.fileId')}</dt>
            <dd>{game.id}</dd>
          </div>
          <div>
            <dt>{t('editor.info.created')}</dt>
            <dd>{new Date(game.createdAt).toLocaleString(locale())}</dd>
          </div>
          <div>
            <dt>{t('editor.info.format')}</dt>
            <dd>{t('editor.info.schema', { version: game.schemaVersion })}</dd>
          </div>
        </dl>
      </div>
    </div>
  )
}
