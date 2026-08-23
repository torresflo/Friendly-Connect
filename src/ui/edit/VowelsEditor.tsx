import type { GameFile } from '@/engine/schema'
import { missingVowelsDisplay } from '@/engine/vowels'
import type { UpdateFn } from '../routes/Editor'
import styles from './edit.module.css'

/**
 * Round 4. Only the answers are stored - what appears on the board is derived
 * from them, and shown live here so you can see exactly what the teams get.
 */
export function VowelsEditor({ game, update }: { game: GameFile; update: UpdateFn }) {
  return (
    <div className={styles.section}>
      <header className={styles.sectionHead}>
        <h2>Missing Vowels</h2>
        <p className="muted">
          Four categories of four. Type the real answer; the vowels are removed
          and the letters regrouped automatically. Override the spacing only if
          the automatic one gives the game away.
        </p>
      </header>

      <div className={styles.grid}>
        {game.rounds.missingVowels.map((group, groupIndex) => (
          <article key={group.id} className={`panel ${styles.card}`}>
            <div className="field">
              <label>Category {groupIndex + 1}</label>
              <input
                className="input"
                value={group.category}
                placeholder="Board games"
                onChange={(event) =>
                  update((draft) => {
                    const target = draft.rounds.missingVowels[groupIndex]
                    if (target) target.category = event.target.value
                  })
                }
              />
            </div>

            {group.items.map((item, itemIndex) => (
              <div key={item.id} className={styles.vowelItem}>
                <input
                  className="input"
                  value={item.answer}
                  placeholder={`Answer ${itemIndex + 1}`}
                  onChange={(event) =>
                    update((draft) => {
                      const target = draft.rounds.missingVowels[groupIndex]?.items[itemIndex]
                      if (target) target.answer = event.target.value
                    })
                  }
                />

                <p className={styles.vowelPreview}>
                  {item.answer ? missingVowelsDisplay(item) : <span className="faint">—</span>}
                </p>

                <details className={styles.override}>
                  <summary className="faint">Override spacing</summary>
                  <input
                    className="input"
                    value={item.displayOverride ?? ''}
                    placeholder="Leave blank to use the automatic spacing"
                    onChange={(event) =>
                      update((draft) => {
                        const target = draft.rounds.missingVowels[groupIndex]?.items[itemIndex]
                        if (target) target.displayOverride = event.target.value || undefined
                      })
                    }
                  />
                </details>
              </div>
            ))}
          </article>
        ))}
      </div>
    </div>
  )
}
