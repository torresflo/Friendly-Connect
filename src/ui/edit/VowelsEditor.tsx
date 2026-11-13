import { MIN_MISSING_VOWELS_GROUPS, type GameFile, type MissingVowelsGroup } from '@/engine/schema'
import { missingVowelsDisplay } from '@/engine/vowels'
import { emptyTiebreak, emptyVowelsGroup } from '@/storage/file'
import type { UpdateFn } from '../routes/Editor'
import styles from './edit.module.css'
import { moveItem, useReorder } from './useReorder'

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
  const { itemProps, handle } = useReorder('vowels-group', (from, to) =>
    update((draft) => moveItem(draft.rounds.missingVowels, from, to)),
  )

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
          <article
            key={group.id}
            data-reorder-item
            {...itemProps(groupIndex)}
            className={`panel ${styles.card} ${itemProps(groupIndex).className}`}
          >
            <div className="field">
              <div className={styles.vowelGroupHead}>
                <label htmlFor={`${group.id}-category`}>
                  {handle(groupIndex, `Move category ${groupIndex + 1}`)} Category {groupIndex + 1}
                </label>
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

            <VowelItems group={group} groupIndex={groupIndex} update={update} />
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

      <TiebreakCard game={game} update={update} />
    </div>
  )
}

/**
 * The spare clue, for a match that ends level. It is a Missing Vowels clue, so
 * it is written here - but it is one clue with a category of its own rather
 * than a fifth category of four, because sudden death asks exactly one question.
 */
function TiebreakCard({ game, update }: { game: GameFile; update: UpdateFn }) {
  const tiebreak = game.rounds.tiebreak

  if (!tiebreak) {
    return (
      <div className={styles.tiebreak}>
        <h3>Tiebreak</h3>
        <p className="muted">
          This game was written before sudden death and has no spare clue, so a
          match that ends level would stay level.
        </p>
        <button
          type="button"
          className="btn"
          onClick={() =>
            update((draft) => {
              draft.rounds.tiebreak = emptyTiebreak()
            })
          }
        >
          Add the tiebreak clue
        </button>
      </div>
    )
  }

  return (
    <div className={styles.tiebreak}>
      <h3>Tiebreak</h3>
      <p className="muted">
        Played only if the scores are level after Missing Vowels, and played
        until a team takes it — there is no clock and no way past it.
      </p>

      <div className={`panel ${styles.card} ${styles.tiebreakCard}`}>
        <div className="field">
          <label htmlFor="tiebreak-category">Category</label>
          <input
            id="tiebreak-category"
            className="input"
            value={tiebreak.category}
            placeholder="Capital cities"
            onChange={(event) =>
              update((draft) => {
                if (draft.rounds.tiebreak) draft.rounds.tiebreak.category = event.target.value
              })
            }
          />
        </div>

        <div className={styles.vowelItem}>
          <input
            className="input"
            value={tiebreak.item.answer}
            placeholder="The clue"
            onChange={(event) =>
              update((draft) => {
                if (draft.rounds.tiebreak) draft.rounds.tiebreak.item.answer = event.target.value
              })
            }
          />

          <p className={styles.vowelPreview}>
            {tiebreak.item.answer ? (
              missingVowelsDisplay(tiebreak.item)
            ) : (
              <span className="faint">—</span>
            )}
          </p>

          <details className={styles.override}>
            <summary className="faint">Override spacing</summary>
            <input
              className="input"
              value={tiebreak.item.displayOverride ?? ''}
              placeholder="Leave blank to use the automatic spacing"
              onChange={(event) =>
                update((draft) => {
                  if (draft.rounds.tiebreak) {
                    draft.rounds.tiebreak.item.displayOverride = event.target.value || undefined
                  }
                })
              }
            />
          </details>
        </div>
      </div>
    </div>
  )
}

/** The four clues of one category, draggable into a new order. */
function VowelItems({
  group,
  groupIndex,
  update,
}: {
  group: MissingVowelsGroup
  groupIndex: number
  update: UpdateFn
}) {
  const { itemProps, handle } = useReorder(`vowels-item-${group.id}`, (from, to) =>
    update((draft) => {
      const target = draft.rounds.missingVowels[groupIndex]
      if (target) moveItem(target.items, from, to)
    }),
  )
  return (
    <>
      {group.items.map((item, itemIndex) => (
              <div
                key={item.id}
                data-reorder-item
                {...itemProps(itemIndex)}
                className={`${styles.vowelItem} ${itemProps(itemIndex).className}`}
              >
                {handle(itemIndex, `Move answer ${itemIndex + 1}`)}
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
    </>
  )
}
