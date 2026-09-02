import { randomSeed } from '@/engine/rng'
import { buildTiles } from '@/engine/machine/wall'
import type { GameFile } from '@/engine/schema'
import type { UpdateFn } from '../routes/Editor'
import { GrowingTextarea } from './GrowingTextarea'
import { NotesField } from './NotesField'
import styles from './edit.module.css'

const GROUP_COLOURS = ['--c-wall-1', '--c-wall-2', '--c-wall-3', '--c-wall-4']

/**
 * Round 3. Two walls, one per team, each four groups of four. The preview
 * shows the real shuffled layout the teams will see, so a wall that looks
 * unfair here will look unfair on the night.
 */
export function WallEditor({ game, update }: { game: GameFile; update: UpdateFn }) {
  return (
    <div className={styles.section}>
      <header className={styles.sectionHead}>
        <h2>Connecting Wall</h2>
        <p className="muted">
          Sixteen clues resolving into four groups. Worth up to 10: a point per
          group, a point per connection named, and two more for a perfect wall.
        </p>
      </header>

      {game.rounds.walls.map((wall, wallIndex) => (
        <section key={wall.id} className={styles.wallBlock}>
          <header className={styles.wallHead}>
            <h3>Wall {wallIndex + 1}</h3>
            <span className="faint">played by team {wallIndex === 0 ? 'A' : 'B'}</span>
            <div className="spacer" />
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() =>
                update((draft) => {
                  const target = draft.rounds.walls[wallIndex]
                  if (target) target.layoutSeed = randomSeed()
                })
              }
            >
              Shuffle layout
            </button>
          </header>

          <div className={styles.wallLayout}>
            <div className={styles.wallGroups}>
              {wall.groups.map((group, groupIndex) => (
                <div
                  key={group.id}
                  className={`panel ${styles.card}`}
                  style={{ borderLeft: `3px solid var(${GROUP_COLOURS[groupIndex]})` }}
                >
                  <div className="field">
                    <label>Connection {groupIndex + 1}</label>
                    <input
                      className="input"
                      value={group.connection}
                      placeholder="They are all…"
                      onChange={(event) =>
                        update((draft) => {
                          const target = draft.rounds.walls[wallIndex]?.groups[groupIndex]
                          if (target) target.connection = event.target.value
                        })
                      }
                    />
                  </div>

                  <NotesField
                    id={`${group.id}-notes`}
                    value={group.notes}
                    onChange={(next) =>
                      update((draft) => {
                        const target = draft.rounds.walls[wallIndex]?.groups[groupIndex]
                        if (target) target.notes = next
                      })
                    }
                  />

                  {/* A tile takes its clue over several lines if it is
                      written that way - the board keeps the breaks and sets
                      the tile smaller to hold them - so these grow to fit
                      rather than scrolling one line sideways. */}
                  <div className={styles.clueRow}>
                    {group.clues.map((clue, clueIndex) => (
                      <GrowingTextarea
                        key={clueIndex}
                        value={clue}
                        placeholder={`Clue ${clueIndex + 1}`}
                        label={`Clue ${clueIndex + 1}`}
                        onChange={(next) =>
                          update((draft) => {
                            const target = draft.rounds.walls[wallIndex]?.groups[groupIndex]
                            if (target) target.clues[clueIndex] = next
                          })
                        }
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <WallPreview wall={wall} />
          </div>
        </section>
      ))}
    </div>
  )
}

/** The board as the team will see it, using the same shuffle the game uses. */
function WallPreview({ wall }: { wall: GameFile['rounds']['walls'][number] }) {
  const tiles = buildTiles(wall)
  const groupIndexById = new Map(wall.groups.map((group, index) => [group.id, index]))

  return (
    <div className={styles.previewWrap}>
      <p className="eyebrow">Preview</p>
      <div className={styles.preview}>
        {tiles.map((tile) => {
          const index = groupIndexById.get(tile.groupId) ?? 0
          return (
            <div
              key={tile.id}
              className={styles.previewTile}
              style={{ boxShadow: `inset 0 -3px 0 var(${GROUP_COLOURS[index]})` }}
              title={wall.groups[index]?.connection || 'No connection set'}
            >
              {tile.text || <span className="faint">empty</span>}
            </div>
          )
        })}
      </div>
      <p className="faint">
        Colours are the editor's hint only — teams see a plain grid.
      </p>
    </div>
  )
}
