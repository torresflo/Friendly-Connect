import { useEffect, useRef } from 'react'
import { musicFile } from '@/assets/manifest'
import { currentGroup, currentItem } from '@/engine/machine/missingVowels'
import type { VowelsStage } from '@/engine/machine/types'
import { t } from '@/i18n'
import type { RoundProps } from './RoundProps'
import { VowelsBoard } from './VowelsBoard'
import styles from './VowelsBoard.module.css'

/**
 * Round 4. A buzzer round. One clock runs the whole round and never stops;
 * like rounds 1 to 3, it hangs in the page header rather than over the board.
 *
 * This is the projected board. What the room actually reads - the category, the
 * stripped clue, the two lamps - is `VowelsBoard`, which sudden death draws too.
 * What lives here is the round: its clock, its music, its category cards and the
 * screen it ends on.
 */
export function MissingVowelsRound({ state, sound }: RoundProps) {
  const vowels = state.vowels
  const group = vowels ? currentGroup(state.game, vowels) : undefined
  const item = vowels ? currentItem(state.game, vowels) : undefined

  /*
   * One clock runs the whole round, so the music is one track as long as it:
   * it starts when the host starts the first category and is then left to play
   * itself out. The clock running out cuts nothing off - the track is that
   * length and arrives at its own end with it.
   *
   * The latch is what keeps it playing: `running` goes false when the round
   * ends, and keying the music on that would cut the track off at the very
   * moment the clock did.
   *
   * Running out of clues is the one thing that ends the round early, and it
   * leaves a bed playing under a board with nothing on it. So that - and only
   * that - stops the music, and sounds the end of the round in its place.
   */
  const seconds = state.settings.missingVowelsSeconds
  const clockStarted = vowels !== null && (vowels.running || vowels.secondsLeft < seconds)
  const playedOut = vowels !== null && vowels.stage === 'done' && !vowels.timedOut
  const bedPlaying = clockStarted && !playedOut

  useEffect(() => {
    if (!bedPlaying) return
    sound.playMusic(musicFile(seconds))
    return () => sound.stopMusic()
  }, [bedPlaying, seconds, sound])

  /*
   * Cues on what changed, as in every other round. A clue is displayed on the
   * way into 'playing', and only ever once: a buzz leads to 'revealed', never
   * back. A buzz is the way *out* of 'playing' - which is what tells a real
   * buzz from the clue being passed on after a wrong answer, where the stage
   * was already 'buzzed' and only the team on the hook changes.
   */
  const before = useRef<{ stage: VowelsStage; secondsLeft: number; timedOut: boolean } | null>(null)
  useEffect(() => {
    if (!vowels) {
      before.current = null
      return
    }
    const now = { stage: vowels.stage, secondsLeft: vowels.secondsLeft, timedOut: vowels.timedOut }
    const previous = before.current
    before.current = now
    if (!previous) return

    if (now.stage === 'playing' && previous.stage !== 'playing') sound.play('vowels-clue')
    if (now.stage === 'buzzed' && previous.stage === 'playing') sound.play('vowels-buzzer')
    if (previous.secondsLeft > 0 && now.secondsLeft === 0) sound.play('vowels-timer-end')
    /*
     * The round can end before its clock does, when the last clue is played
     * out. To the room that is the same moment as time running out - the board
     * stops and the round is over - so it is the same cue, and the `timedOut`
     * guard is what keeps the two from both firing on the one ending.
     */
    if (now.stage === 'done' && previous.stage !== 'done' && !now.timedOut) {
      sound.play('vowels-timer-end')
    }
  }, [vowels, sound])

  if (!vowels) return null

  if (vowels.stage === 'done') {
    return (
      <div className={styles.centered}>
        <p className="eyebrow">{t('round.missingVowels.title')}</p>
        <p className={styles.doneText}>
          {vowels.timedOut ? t('host.vowels.timedOut') : t('host.vowels.allPlayed')}
        </p>
      </div>
    )
  }

  if (vowels.stage === 'category') {
    return (
      <div className={styles.centered}>
        <p className="eyebrow">{t('round.missingVowels.title')}</p>
        <h2 className={styles.category}>{group?.category}</h2>
      </div>
    )
  }

  /*
   * The team on the hook got there by buzzing, unless the other team has
   * already missed - then the clue was passed to them and they answer with no
   * buzz of their own.
   */
  const passed = vowels.lockedOut.length > 0
  const onTheHook = vowels.buzzed === null ? null : state.teams[vowels.buzzed].name

  return (
    <VowelsBoard
      state={state}
      category={group?.category ?? ''}
      item={item}
      revealed={vowels.stage === 'revealed'}
      banner={
        vowels.buzzed === null
          ? null
          : {
              team: vowels.buzzed,
              text: passed
                ? t('play.overTo', { team: onTheHook ?? '' })
                : t('play.buzzedIn', { team: onTheHook ?? '' }),
            }
      }
      lit={vowels.buzzed}
      lockedOut={vowels.lockedOut}
      live={vowels.stage === 'playing'}
    />
  )
}
