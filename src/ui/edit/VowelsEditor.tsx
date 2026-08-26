import { MIN_MISSING_VOWELS_GROUPS, type GameFile } from '@/engine/schema'
import { missingVowelsDisplay } from '@/engine/vowels'
import { emptyVowelsGroup } from '@/storage/file'
import type { UpdateFn } from '../routes/Editor'
import styles from './edit.module.css'

/**
 * Round 4. Only the answers are stored - what appears on the board is derived
 * from them, and shown live here so you can see exactly what the teams get.
 *
 * Four categories is the floor, not the ceiling: the round is one clock, so an
 * extra category is extra clues to reach rather than extra time, and a host who
 * would rather run out of clock than out of board can add as many as they like.
 */
export function VowelsEditor({ game, update }: { game: GameFile; update: UpdateFn }) {
  const groups = game.rounds.missingVowels
  const removable = groups.length > MIN_MISSING_VOWELS_GROUPS

  return (
    <div className={styles.section}>
      <header className={styles.sectionHead}>
        <h2>Missing Vowels</h2>
        <p className="muted">
          Categories of four. Type the real answer; the vowels are removed and
          the letters regrouped automatically. Override the spacing only if the
          automatic one gives the game away. Four categories are the minimum -
          add more and the round simply plays until the clock runs out.
        </p>
      </header>

      <div className={styles.grid}>
        {groups.map((group, groupIndex) => (
          <article key={group.id} className={`panel ${styles.card}`}>
            <div className="field">
              <div className={styles.vowelGroupHead}>
                <label htmlFor={`${group.id}-category`}>Category {groupIndex + 1}</label>
                {removable && (
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    aria-label={`Remove category ${groupIndex + 1}`}
                    onClick={() =>
                      update((draft) => {
                        draft.rounds.missingVowels.splice(groupIndex, 1)
                      })
                    }
                  >
                    Remove
                  </button>
                )}
              </div>
              <input
                id={`${group.id}-category`}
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

      <div>
        <button
          type="button"
          className="btn"
          onClick={() =>
            update((draft) => {
              draft.rounds.missingVowels.push(emptyVowelsGroup())
            })
          }
        >
          Add a category
        </button>
      </div>
    </div>
  )
}
