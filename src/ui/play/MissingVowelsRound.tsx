import { useEffect, useRef } from 'react'
import { musicFile } from '@/assets/manifest'
import { currentGroup, currentItem } from '@/engine/machine/missingVowels'
import { missingVowelsDisplay } from '@/engine/vowels'
import type { TeamIndex, VowelsStage } from '@/engine/machine/types'
import type { RoundProps } from './RoundProps'
import styles from './MissingVowelsRound.module.css'

/**
 * Round 4. A buzzer round. One clock runs the whole round and never stops;
 * like rounds 1 to 3, it hangs in the page header rather than over the board.
 *
 * This is the projected board. The buzzers on it are lamps, not buttons - the
 * room watches them light. They are pressed on the host screen (A and L) and on
 * the teams' phones.
 */
export function MissingVowelsRound({ state, sound }: RoundProps) {
  const vowels = state.vowels
  const group = vowels ? currentGroup(state.game, vowels) : undefined
  const item = vowels ? currentItem(state.game, vowels) : undefined

  /*
   * The team on the hook got there by buzzing, unless the other team has
   * already missed - then the clue was passed to them and they answer with no
   * buzz of their own.
   */
  const passed = (vowels?.lockedOut.length ?? 0) > 0

  /*
   * One clock runs the whole round and never stops, so the music is one track
   * as long as it: it starts when the host starts the first category and is
   * then left to play itself out. Nothing cuts it off - not the clock running
   * out, not the last clue - only leaving the round.
   *
   * The latch is what keeps it playing: `running` goes false when the round
   * ends, and keying the music on that would cut the track off at the very
   * moment the clock did.
   */
  const seconds = state.settings.missingVowelsSeconds
  const clockStarted = vowels !== null && (vowels.running || vowels.secondsLeft < seconds)

  useEffect(() => {
    if (!clockStarted) return
    sound.playMusic(musicFile(seconds))
    return () => sound.stopMusic()
  }, [clockStarted, seconds, sound])

  /*
   * Cues on what changed, as in every other round. A clue is displayed on the
   * way into 'playing', and only ever once: a buzz leads to 'revealed', never
   * back. A buzz is the way *out* of 'playing' - which is what tells a real
   * buzz from the clue being passed on after a wrong answer, where the stage
   * was already 'buzzed' and only the team on the hook changes.
   */
  const before = useRef<{ stage: VowelsStage; secondsLeft: number } | null>(null)
  useEffect(() => {
    if (!vowels) {
      before.current = null
      return
    }
    const now = { stage: vowels.stage, secondsLeft: vowels.secondsLeft }
    const previous = before.current
    before.current = now
    if (!previous) return

    if (now.stage === 'playing' && previous.stage !== 'playing') sound.play('vowels-clue')
    if (now.stage === 'buzzed' && previous.stage === 'playing') sound.play('vowels-buzzer')
    if (previous.secondsLeft > 0 && now.secondsLeft === 0) sound.play('vowels-timer-end')
  }, [vowels, sound])

  if (!vowels) return null

  if (vowels.stage === 'done') {
    return (
      <div className={styles.centered}>
        <p className="eyebrow">Missing Vowels</p>
        <p className={styles.doneText}>
          {vowels.timedOut ? "Time's up" : 'All clues played'}
        </p>
      </div>
    )
  }

  if (vowels.stage === 'category') {
    return (
      <div className={styles.centered}>
        <p className="eyebrow">Missing Vowels</p>
        <h2 className={styles.category}>{group?.category}</h2>
      </div>
    )
  }

  const display = item ? missingVowelsDisplay(item) : ''
  const revealed = vowels.stage === 'revealed'

  return (
    <div className={styles.round}>
      <div className={styles.stage}>
        {/* The category is this round's connection, so it wears the same plate
            a named connection wears in rounds 1 to 3 - and rides with the clue
            rather than hanging at the top of the screen, because the room has
            to read the pair together. */}
        <div className={`answer-plate ${styles.categoryPlate}`}>
          <p className="answer-plate__text">{group?.category}</p>
        </div>

        <p className={styles.clue} data-revealed={revealed || undefined}>
          {revealed ? item?.answer : display}
        </p>

        {vowels.stage === 'buzzed' && vowels.buzzed !== null && (
          <p className={styles.buzz} data-side={vowels.buzzed === 0 ? 'a' : 'b'}>
            {passed
              ? `Over to ${state.teams[vowels.buzzed].name}`
              : `${state.teams[vowels.buzzed].name} buzzed in`}
          </p>
        )}

        {revealed && <p className={styles.stripped}>{display}</p>}
      </div>

      <div className={styles.buzzers}>
        {([0, 1] as TeamIndex[]).map((team) => (
          <div
            key={team}
            className={styles.buzzer}
            data-side={team === 0 ? 'a' : 'b'}
            data-active={vowels.buzzed === team || undefined}
            data-dim={vowels.stage !== 'playing' || vowels.lockedOut.includes(team) || undefined}
          >
            {state.teams[team].name}
            {vowels.lockedOut.includes(team) && <span className={styles.out}>out</span>}
          </div>
        ))}
      </div>
    </div>
  )
}
