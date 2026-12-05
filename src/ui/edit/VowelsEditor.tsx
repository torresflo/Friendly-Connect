import {
  MIN_MISSING_VOWELS_GROUPS,
  type GameFile,
  type GameLanguage,
  type MissingVowelsGroup,
} from '@/engine/schema'
import { missingVowelsDisplay } from '@/engine/vowels'
import { t } from '@/i18n'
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
        <h2>{t('round.missingVowels.title')}</h2>
        <p className="muted">
          {t('editor.vowels.help')}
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
                  {handle(groupIndex, t('editor.vowels.move', { n: groupIndex + 1 }))}{' '}
                  {t('editor.vowels.category', { n: groupIndex + 1 })}
                </label>
                {removable && (
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    aria-label={t('editor.vowels.removeLabel', { n: groupIndex + 1 })}
                    onClick={() =>
                      update((draft) => {
                        draft.rounds.missingVowels.splice(groupIndex, 1)
                      })
                    }
                  >
                    {t('editor.vowels.remove')}
                  </button>
                )}
              </div>
              <input
                id={`${group.id}-category`}
                className="input"
                value={group.category}
                placeholder={t('editor.vowels.category.placeholder')}
                onChange={(event) =>
                  update((draft) => {
                    const target = draft.rounds.missingVowels[groupIndex]
                    if (target) target.category = event.target.value
                  })
                }
              />
            </div>

            <VowelItems
              group={group}
              groupIndex={groupIndex}
              language={game.language}
              update={update}
            />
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
          {t('editor.vowels.add')}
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
        <h3>{t('editor.tiebreak.title')}</h3>
        <p className="muted">{t('editor.tiebreak.missing')}</p>
        <button
          type="button"
          className="btn"
          onClick={() =>
            update((draft) => {
              draft.rounds.tiebreak = emptyTiebreak()
            })
          }
        >
          {t('editor.tiebreak.add')}
        </button>
      </div>
    )
  }

  return (
    <div className={styles.tiebreak}>
      <h3>{t('editor.tiebreak.title')}</h3>
      <p className="muted">{t('editor.tiebreak.help')}</p>

      <div className={`panel ${styles.card} ${styles.tiebreakCard}`}>
        <div className="field">
          <label htmlFor="tiebreak-category">{t('editor.tiebreak.category')}</label>
          <input
            id="tiebreak-category"
            className="input"
            value={tiebreak.category}
            placeholder={t('editor.tiebreak.category.placeholder')}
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
            placeholder={t('editor.tiebreak.clue')}
            onChange={(event) =>
              update((draft) => {
                if (draft.rounds.tiebreak) draft.rounds.tiebreak.item.answer = event.target.value
              })
            }
          />

          <p className={styles.vowelPreview}>
            {tiebreak.item.answer ? (
              missingVowelsDisplay(tiebreak.item, game.language)
            ) : (
              <span className="faint">—</span>
            )}
          </p>

          <details className={styles.override}>
            <summary className="faint">{t('editor.vowels.override')}</summary>
            <input
              className="input"
              value={tiebreak.item.displayOverride ?? ''}
              placeholder={t('editor.vowels.override.placeholder')}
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
  language,
  update,
}: {
  group: MissingVowelsGroup
  groupIndex: number
  language: GameLanguage | undefined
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
                {handle(itemIndex, t('editor.vowels.moveAnswer', { n: itemIndex + 1 }))}
                <input
                  className="input"
                  value={item.answer}
                  placeholder={t('editor.vowels.answer', { n: itemIndex + 1 })}
                  onChange={(event) =>
                    update((draft) => {
                      const target = draft.rounds.missingVowels[groupIndex]?.items[itemIndex]
                      if (target) target.answer = event.target.value
                    })
                  }
                />

                <p className={styles.vowelPreview}>
                  {item.answer ? missingVowelsDisplay(item, language) : <span className="faint">—</span>}
                </p>

                <details className={styles.override}>
                  <summary className="faint">{t('editor.vowels.override')}</summary>
                  <input
                    className="input"
                    value={item.displayOverride ?? ''}
                    placeholder={t('editor.vowels.override.placeholder')}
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
