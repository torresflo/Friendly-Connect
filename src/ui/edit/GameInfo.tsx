import type { GameFile } from '@/engine/schema'
import type { UpdateFn } from '../routes/Editor'
import styles from './edit.module.css'

export function GameInfo({ game, update }: { game: GameFile; update: UpdateFn }) {
  return (
    <div className={styles.section}>
      <header className={styles.sectionHead}>
        <h2>Game info</h2>
        <p className="muted">
          Six Connections, six Sequences, two walls and four Missing Vowels
          categories make a complete match.
        </p>
      </header>

      <div className={`panel ${styles.card} ${styles.infoCard}`}>
        <div className="field">
          <label htmlFor="game-title">Title</label>
          <input
            id="game-title"
            className="input"
            value={game.title}
            placeholder="Christmas 2026"
            onChange={(event) =>
              update((draft) => {
                draft.title = event.target.value
              })
            }
          />
        </div>

        <div className="field">
          <label htmlFor="game-author">Author (optional)</label>
          <input
            id="game-author"
            className="input"
            value={game.author ?? ''}
            placeholder="Your name"
            onChange={(event) =>
              update((draft) => {
                draft.author = event.target.value || undefined
              })
            }
          />
        </div>

        <dl className={styles.meta}>
          <div>
            <dt>File id</dt>
            <dd>{game.id}</dd>
          </div>
          <div>
            <dt>Created</dt>
            <dd>{new Date(game.createdAt).toLocaleString()}</dd>
          </div>
          <div>
            <dt>Format</dt>
            <dd>schema v{game.schemaVersion}</dd>
          </div>
        </dl>
      </div>
    </div>
  )
}
