import { useEffect, useRef } from 'react'
import { matchResult } from '@/engine/machine/match'
import type { TiebreakStage } from '@/engine/machine/types'
import type { RoundProps } from './RoundProps'
import { VowelsBoard } from './VowelsBoard'
import styles from './VowelsBoard.module.css'

/**
 * Sudden death, on the projected board.
 *
 * It is one more Missing Vowels clue and it is drawn as one, on the same board -
 * the room should recognise the question, not be introduced to a new game. What
 * is missing is the clock: this round cannot run out, so nothing hangs in the
 * header and no music plays against it. The clue simply stays up until a team
 * takes it.
 *
 * The answer is never on the board while the clue is live. Revealing it would
 * end the contest, so it goes up with the winner and not a moment earlier.
 */
export function TiebreakRound({ state, sound }: RoundProps) {
  const tiebreak = state.tiebreak
  const clue = state.game.rounds.tiebreak

  /* Cues on what changed, exactly as round 4 does them - and the same two cues,
     because to the room this is the same kind of moment. */
  const before = useRef<TiebreakStage | null>(null)
  useEffect(() => {
    if (!tiebreak) {
      before.current = null
      return
    }
    const now = tiebreak.stage
    const previous = before.current
    before.current = now
    if (previous === null) return

    if (now === 'playing' && previous !== 'playing') sound.play('vowels-clue')
    if (now === 'buzzed' && previous === 'playing') sound.play('vowels-buzzer')
  }, [tiebreak, sound])

  if (!tiebreak || !clue) return null

  if (tiebreak.stage === 'category') {
    return (
      <div className={styles.centered}>
        <p className="eyebrow">Sudden death</p>
        <h2 className={styles.category}>{clue.category}</h2>
        <p className={styles.doneText}>One clue. One buzz. It decides the match.</p>
      </div>
    )
  }

  if (tiebreak.stage === 'done') {
    // The winner is read off the scores, which is all "won it" ever means -
    // the team that buzzed took the point, or lost one and with it the match.
    const { winner } = matchResult(state)
    return (
      <div className={styles.centered}>
        <p className="eyebrow">Sudden death</p>
        <h2 className={styles.category}>{clue.item.answer}</h2>
        {winner !== null && <p className={styles.doneText}>{state.teams[winner].name} win</p>}
      </div>
    )
  }

  return (
    <VowelsBoard
      state={state}
      category={clue.category}
      item={clue.item}
      revealed={false}
      buzzed={tiebreak.buzzed}
      // Nobody is ever out: a team that misses has already lost the match.
      lockedOut={[]}
      live={tiebreak.stage === 'playing'}
    />
  )
}
