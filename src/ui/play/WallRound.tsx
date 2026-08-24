import { useEffect, useMemo, useRef, useState } from 'react'
import { musicFile } from '@/assets/manifest'
import { WALL_GLYPHS } from '@/engine/glyphs'
import {
  connectionRevealed,
  livesLeft,
  looseTiles,
  unresolvedRows,
  wallFor,
} from '@/engine/machine/wall'
import { WALL_LIVES } from '@/engine/scoring'
import type { WallGroup } from '@/engine/schema'
import { GlyphButton } from '../components/Glyph'
import { useHostControls, type HostControl } from './HostBar'
import type { RoundProps } from '../routes/Play'
import styles from './WallRound.module.css'

/**
 * Round 3. It opens on the Lion and the Water: the team picks one and that is
 * the wall they get. The board stays blank until the host puts the tiles up,
 * all sixteen together, which is also when the clock starts. The grid then
 * reflows as groups are resolved - solved rows lock to the top in their own
 * colour, the rest stay loose below.
 *
 * A wall the team does not finish stops where they left it. The host can then
 * put the groups they never found up on the board - the wall comes out, still
 * saying nothing - before asking them for the connections.
 *
 * Nothing is given away when the wall stops. The connections arrive one at a
 * time, on the same plate rounds 1 and 2 put their answers on, as the host
 * reveals them.
 *
 * In test mode every tile carries its group's connection from the start, so a
 * wall can be checked without solving it. It is a label only - the rules, the
 * lives and the clock are exactly the same.
 */
export function WallRound({ state, dispatch, sound, setControls }: RoundProps) {
  const wall = state.wall
  const wallData = wall ? wallFor(wall, state.game) : null
  const groupsById = useMemo(() => {
    const map = new Map<string, { group: WallGroup; index: number }>()
    wallData?.groups.forEach((group, index) => map.set(group.id, { group, index }))
    return map
  }, [wallData])

  /*
   * A wrong attempt should be seen as well as heard. The engine's shakeToken
   * only counts; turning it into a flag that clears itself is presentation,
   * and keeps the animation off the solved rows. The sound it makes is left
   * to the cues below, so every cue this round has is decided in one place.
   */
  const shakeToken = wall?.shakeToken ?? 0
  const [shaking, setShaking] = useState(false)
  useEffect(() => {
    if (shakeToken === 0) return
    setShaking(true)
    const timer = setTimeout(() => setShaking(false), 450)
    return () => clearTimeout(timer)
  }, [shakeToken])

  /*
   * The music is as long as the wall's clock and starts with it - on the
   * reveal, when the tiles go up - and it plays for exactly as long as the
   * wall is being solved. However the wall ends, solved or failed, the track
   * goes with it: the room is looking at a finished board, and round 3's own
   * end cue is what marks the moment.
   */
  const seconds = state.settings.wallSeconds
  const wallMusic = wall !== null && wall.stage === 'solving'

  useEffect(() => {
    if (!wallMusic) return
    sound.playMusic(musicFile(seconds))
    return () => sound.stopMusic()
  }, [wallMusic, seconds, sound])

  /*
   * Cues fire on what changed rather than on what the wall is, so the ticking
   * clock re-renders in silence. A fourth tile never rests on the board - the
   * engine checks it the moment it lands - so from here a pick is the
   * selection growing, or a four being resolved or rejected.
   */
  const before = useRef<{
    selected: number
    solved: number
    shakeToken: number
    stage: string
  } | null>(null)
  useEffect(() => {
    if (!wall) {
      before.current = null
      return
    }
    const now = {
      selected: wall.selected.length,
      solved: wall.solved.length,
      shakeToken: wall.shakeToken,
      stage: wall.stage,
    }
    const previous = before.current
    before.current = now
    if (!previous) return

    const grouped = now.solved > previous.solved
    const rejected = now.shakeToken > previous.shakeToken
    if (now.selected > previous.selected || grouped || rejected) sound.play('wall-select')
    if (grouped) sound.play('wall-correct')
    if (rejected) sound.play('wall-wrong')
    // Resolving the third group resolves the fourth, so the wall can come out
    // in one jump - the count is what says it is done, not the step.
    if (grouped && now.solved === 4) sound.play('wall-solved')
    // One cue for both ways a wall is lost, because they are the same moment
    // to the room: the board stops with groups still standing. The stage says
    // so whether it was the clock or the last life that did it.
    if (previous.stage === 'solving' && now.stage === 'failed') sound.play('wall-timer-end')
  }, [wall, sound])

  const controls = useMemo<HostControl[]>(() => {
    if (!wall) return []

    if (wall.stage === 'picking') {
      return [{ id: 'pick-hint', label: 'Pick a wall (1-2)', disabled: true, onPress: () => {} }]
    }

    if (wall.stage === 'ready') {
      return [
        {
          id: 'reveal-wall',
          label: 'Reveal the wall',
          hotkey: ' ',
          tone: 'primary',
          onPress: () => dispatch({ type: 'REVEAL_WALL' }),
        },
      ]
    }

    if (wall.stage === 'solving') {
      return [
        {
          id: 'clear',
          label: 'Clear selection',
          hotkey: 'x',
          disabled: wall.selected.length === 0,
          onPress: () => dispatch({ type: 'CLEAR_SELECTION' }),
        },
      ]
    }

    if (wall.stage === 'failed') {
      const naming: HostControl = {
        id: 'begin-naming',
        label: 'Ask for the connections',
        hotkey: wall.solutionShown ? ' ' : 'n',
        tone: wall.solutionShown ? 'primary' : 'plain',
        onPress: () => dispatch({ type: 'BEGIN_NAMING' }),
      }
      if (wall.solutionShown) return [naming]
      return [
        {
          id: 'show-solution',
          label: 'Show the solved wall',
          hotkey: ' ',
          tone: 'primary',
          onPress: () => dispatch({ type: 'SHOW_WALL_SOLUTION' }),
        },
        naming,
      ]
    }

    if (wall.stage === 'naming') {
      if (!wall.namingRevealed) {
        return [
          {
            id: 'reveal-connection',
            label: `Show connection ${wall.namingIndex + 1}`,
            hotkey: ' ',
            tone: 'primary',
            onPress: () => dispatch({ type: 'REVEAL_CONNECTION' }),
          },
        ]
      }

      return [
        {
          id: 'named-yes',
          label: 'Connection correct (+1)',
          hotkey: 'c',
          tone: 'good',
          onPress: () => dispatch({ type: 'NAME_VERDICT', correct: true }),
        },
        {
          id: 'named-no',
          label: 'Not quite',
          hotkey: 'x',
          tone: 'danger',
          onPress: () => dispatch({ type: 'NAME_VERDICT', correct: false }),
        },
      ]
    }

    return [
      {
        id: 'next-wall',
        label: wall.team === 0 ? 'Second wall' : 'On to Missing Vowels',
        hotkey: ' ',
        tone: 'primary',
        onPress: () => dispatch({ type: 'NEXT_WALL' }),
      },
    ]
  }, [wall, dispatch])

  useHostControls(setControls, controls)

  if (!wall) return null

  if (wall.stage === 'picking') {
    return (
      <div className={styles.picker}>
        <p className={styles.prompt}>
          <strong>{state.teams[wall.team].name}</strong>, choose your wall
        </p>
        <div className={styles.wallGlyphs}>
          {WALL_GLYPHS.map((glyph) => (
            <GlyphButton
              key={glyph}
              id={glyph}
              taken={wall.taken.includes(glyph)}
              disabled={false}
              onPick={() => dispatch({ type: 'PICK_WALL', glyph })}
            />
          ))}
        </div>
      </div>
    )
  }

  if (!wallData) return null

  const lives = livesLeft(wall)
  // Once the host shows the solution the groups that were never found become
  // rows like any other - so nothing is left loose to click.
  const shown = wall.solutionShown ? unresolvedRows(wall) : []
  const loose = wall.solutionShown ? [] : looseTiles(wall)
  const showConnections = state.testMode
  // The board before it is up: one blank slot per clue on the wall behind it,
  // so the grid is already the right shape when the tiles arrive.
  const blanks = wall.stage === 'ready' ? wallData.groups.flatMap((group) => group.clues) : []

  return (
    <div className={styles.round}>
      {/* The lives stay up on a wall that stopped, so the board the room is
          looking at does not change under them as it comes out. */}
      {lives !== null && (wall.stage === 'solving' || wall.stage === 'failed') && (
        <p className={styles.lives} aria-label={`${lives} lives left`}>
          {Array.from({ length: WALL_LIVES }, (_, i) => (
            <span key={i} className={styles.life} data-spent={i >= lives || undefined} />
          ))}
        </p>
      )}

      <div className={styles.grid}>
        {blanks.map((_, index) => (
          <div key={`blank-${index}`} className={styles.tile} data-hidden />
        ))}

        {[...wall.solved, ...shown].map((solved, row) => {
          const entry = groupsById.get(solved.groupId)
          return solved.tileIds.map((tileId) => {
            const tile = wall.tiles.find((candidate) => candidate.id === tileId)
            return (
              <div key={tileId} className={styles.tile} data-solved={row + 1}>
                <span>{tile?.text}</span>
                {entry && (showConnections || connectionRevealed(wall, solved.groupId)) && (
                  <span className={styles.connection}>{entry.group.connection}</span>
                )}
              </div>
            )
          })
        })}

        {loose.map((tile) => (
          <button
            key={tile.id}
            type="button"
            className={styles.tile}
            data-selected={wall.selected.includes(tile.id) || undefined}
            data-shake={shaking || undefined}
            disabled={wall.stage !== 'solving' || wall.frozen}
            onClick={() => dispatch({ type: 'SELECT_TILE', tileId: tile.id })}
          >
            <span>{tile.text}</span>
            {showConnections && (
              <span className={`${styles.connection} ${styles.spoiler}`}>
                {groupsById.get(tile.groupId)?.group.connection}
              </span>
            )}
          </button>
        ))}
      </div>

      {wall.stage === 'naming' && <Naming wall={wall} groupsById={groupsById} />}

      {wall.stage === 'done' && (
        <div className={styles.result}>
          <p className="eyebrow">Wall complete</p>
          <p className={styles.resultScore}>
            {wall.awarded} point{wall.awarded === 1 ? '' : 's'} to{' '}
            {state.teams[wall.team].name}
          </p>
          <p className="muted">
            {wall.solved.length} group{wall.solved.length === 1 ? '' : 's'} resolved ·{' '}
            {wall.namingResults.filter(Boolean).length} connection
            {wall.namingResults.filter(Boolean).length === 1 ? '' : 's'} named
            {wall.awarded === 10 && ' · perfect wall'}
          </p>
        </div>
      )}
    </div>
  )
}

/**
 * The naming stage: one connection at a time, in the order they were
 * resolved, and each one hidden until the host shows it. Revealed, it lands
 * on the same plate rounds 1 and 2 use, directly under the wall.
 */
function Naming({
  wall,
  groupsById,
}: {
  wall: NonNullable<RoundProps['state']['wall']>
  groupsById: Map<string, { group: WallGroup; index: number }>
}) {
  const groupId = wall.namingOrder[wall.namingIndex]
  const entry = groupId ? groupsById.get(groupId) : undefined
  const wasResolved = wall.namingIndex < wall.solved.length

  return (
    <div className={styles.naming}>
      <p className="eyebrow">
        Connection {wall.namingIndex + 1} of {wall.namingOrder.length}
        {!wasResolved && ' · not resolved'}
      </p>

      {wall.namingRevealed && (
        <div className="answer-plate">
          <p className="answer-plate__text">{entry?.group.connection}</p>
          <p className={`muted ${styles.namingClues}`}>{entry?.group.clues.join(' · ')}</p>
        </div>
      )}
    </div>
  )
}
