import { useEffect, useRef } from 'react'
import { TIEBREAK_MUSIC } from '@/assets/manifest'
import { matchResult } from '@/engine/machine/match'
import type { TeamIndex, TiebreakStage } from '@/engine/machine/types'
import { t } from '@/i18n'
import type { RoundProps } from './RoundProps'
import { VowelsBoard } from './VowelsBoard'
import styles from './VowelsBoard.module.css'

/**
 * Sudden death, on the projected board.
 *
 * It is one more Missing Vowels clue and it is drawn as one, on the same board -
 * the room should recognise the question, not be introduced to a new game. The
 * answer goes up in the same place and the same face the round 4 answers do,
 * and in place of the stripped clue exactly as they do: the room reads it as
 * the same string with its vowels put back, which is the whole effect.
 *
 * What is missing is the clock. Nothing hangs in the header, and the music is
 * the one track not chosen by a clock length - it loops under the clue for
 * however long the buzz takes, and the verdict is what stops it.
 *
 * The answer is never on the board while the clue is live. Revealing it would
 * end the contest, so it goes up with the verdict and not a moment earlier.
 */
export function TiebreakRound({ state, sound }: RoundProps) {
  const tiebreak = state.tiebreak
  const clue = state.game.rounds.tiebreak
  const stage = tiebreak?.stage

  /*
   * Music for as long as the clue is up. Round 4 latches its track on so a
   * clock running out cannot cut it off; here there is nothing to run out, so
   * the latch is simply the clue being on the board - and the cleanup that
   * stops it is the same one that fires when the verdict lands.
   */
  const clueUp = stage === 'playing' || stage === 'buzzed'
  useEffect(() => {
    if (!clueUp) return
    sound.playMusic(TIEBREAK_MUSIC, { loop: true })
    return () => sound.stopMusic()
  }, [clueUp, sound])

  /* Cues on what changed, exactly as round 4 does them - and the same two for
     the clue and the buzz, because to the room those are the same moments. The
     third is this round's own: only sudden death ends on a verdict. */
  const before = useRef<TiebreakStage | null>(null)
  useEffect(() => {
    if (!stage) {
      before.current = null
      return
    }
    const previous = before.current
    before.current = stage
    if (previous === null) return

    if (stage === 'playing' && previous !== 'playing') sound.play('vowels-clue')
    if (stage === 'buzzed' && previous === 'playing') sound.play('vowels-buzzer')
    if (stage === 'done' && previous !== 'done') sound.play('tiebreak-end')
  }, [stage, sound])

  if (!tiebreak || !clue) return null

  if (tiebreak.stage === 'category') {
    return (
      <div className={styles.centered}>
        <p className="eyebrow">{t('round.tiebreak.title')}</p>
        <h2 className={styles.category}>{clue.category}</h2>
        <p className={styles.doneText}>{t('play.tiebreak.rule')}</p>
      </div>
    )
  }

  // The winner is read off the scores, which is all "won it" ever means - the
  // team that buzzed took the point, or lost one and with it the match.
  const winner = tiebreak.stage === 'done' ? matchResult(state).winner : null
  const named = (team: TeamIndex) => state.teams[team].name

  return (
    <VowelsBoard
      state={state}
      category={clue.category}
      item={clue.item}
      revealed={tiebreak.stage === 'done'}
      banner={
        tiebreak.buzzed !== null
          ? { team: tiebreak.buzzed, text: t('play.buzzedIn', { team: named(tiebreak.buzzed) }) }
          : winner !== null
            ? { team: winner, text: t('final.wins', { team: named(winner) }) }
            : null
      }
      lit={tiebreak.buzzed ?? winner}
      // Nobody is ever out: a team that misses has already lost the match.
      lockedOut={[]}
      live={tiebreak.stage === 'playing'}
    />
  )
}
