import type { GameFile } from '@/engine/schema'
import { locale, t } from '@/i18n'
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
