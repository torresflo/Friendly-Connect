import { useEffect, useMemo, useRef, useState } from 'react'
import { musicFile } from '@/assets/manifest'
import { WALL_GLYPHS } from '@/engine/glyphs'
import { connectionRevealed, livesLeft, looseTiles, wallFor } from '@/engine/machine/wall'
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
   * reveal, when the tiles go up. Only resolving the wall stops it: a team
   * that runs out of time, or spends its lives, has the track play itself out
   * over the naming, because it is due to end about when the clock did.
   */
  const seconds = state.settings.wallSeconds
  const resolved = wall?.solved.length === 4
  const wallMusic =
    wall !== null && wall.stage !== 'picking' && wall.stage !== 'ready' && !resolved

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
    secondsLeft: number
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
      secondsLeft: wall.secondsLeft,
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
    // The second team's wall starts a fresh clock, which is a rise, not a fall.
    if (previous.secondsLeft > 0 && now.secondsLeft === 0) sound.play('wall-timer-end')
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
  const loose = looseTiles(wall)
  const showConnections = state.testMode
  // The board before it is up: one blank slot per clue on the wall behind it,
  // so the grid is already the right shape when the tiles arrive.
  const blanks = wall.stage === 'ready' ? wallData.groups.flatMap((group) => group.clues) : []

  return (
    <div className={styles.round}>
      {lives !== null && wall.stage === 'solving' && (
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

        {wall.solved.map((solved, row) => {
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
