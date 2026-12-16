import { useCallback, useEffect, useMemo, useRef } from 'react'
import { soundFile, type SoundId } from '@/assets/manifest'

/**
 * Plays the audio files supplied in public/assets/audio. Every call is a no-op
 * when the file is missing or the browser blocks playback, so the app is fully
 * usable before any audio has been added.
 *
 * Cues are named; music is asked for by path, because which track plays is
 * decided by the round's clock rather than by the round - see `musicFile`.
 *
 * There are two tracks rather than one, because rounds 1 and 2 can be asked to
 * sound something that is not a bed: on a question whose clues *are* music, the
 * clue itself goes through the speakers and no bed plays under it. They are
 * kept apart so neither can silence the other by accident, and so a round
 * leaving one running is never mistaken for the other.
 *
 * Muting pauses a track rather than forgetting it: the hook remembers what the
 * caller last asked for, so unmuting picks it back up where it was. Pausing the
 * match is the same thing to this hook.
 */

const cache = new Map<string, HTMLAudioElement>()

function element(src: string): HTMLAudioElement {
  const existing = cache.get(src)
  if (existing) return existing
  const audio = new Audio(src)
  audio.preload = 'auto'
  cache.set(src, audio)
  return audio
}

/** A missing file rejects here; silence is the correct outcome. */
function start(audio: HTMLAudioElement | null): void {
  void audio?.play().catch(() => {})
}

export type TrackApi = {
  /**
   * Starts a track from the top, stopping whatever this channel was playing.
   *
   * `loop` is for the one round whose length nobody knows in advance: a track
   * is normally as long as the clock it was chosen for, and sudden death has no
   * clock, so its track goes round until the verdict stops it.
   */
  play: (src: string, options?: { loop?: boolean }) => void
  /** Cuts the track off. Nothing else does - a track left alone finishes. */
  stop: () => void
}

export type SoundApi = {
  /** Fire and forget - short cues like the buzzer. */
  play: (id: SoundId) => void
  playMusic: TrackApi['play']
  stopMusic: TrackApi['stop']
  /**
   * The clue itself, on a question whose clues are music. It is a track and not
   * a cue because the host decides how much of it the room hears.
   */
  playClue: (src: string) => void
  stopClue: TrackApi['stop']
}

/**
 * One channel: at most one track sounding, remembered across a mute.
 *
 * `cached` is the difference between the two callers. Music comes from a
 * handful of files under public/assets, so the elements are worth keeping;
 * clue audio is a data URL out of the game file, and there are as many of them
 * as the game has clues, so those get a fresh element each time rather than a
 * cache keyed on a megabyte of base64.
 */
function useTrack(muted: boolean, cached: boolean): TrackApi {
  const current = useRef<HTMLAudioElement | null>(null)
  /** Whether the caller wants this track sounding, regardless of the mute. */
  const wanted = useRef(false)
  const isMuted = useRef(muted)
  isMuted.current = muted

  const stop = useCallback(() => {
    wanted.current = false
    const playing = current.current
    if (!playing) return
    playing.pause()
    playing.currentTime = 0
    current.current = null
  }, [])

  const play = useCallback(
    (src: string, options: { loop?: boolean } = {}) => {
      stop()
      wanted.current = true
      const audio = cached ? element(src) : new Audio(src)
      // Set every time: cached elements are shared by src, so a track that once
      // looped would go on looping for whoever asked for it next.
      audio.loop = options.loop ?? false
      audio.currentTime = 0
      current.current = audio
      if (!isMuted.current) start(audio)
    },
    [cached, stop],
  )

  useEffect(() => {
    // The track survives the mute, so unmuting does not need the round to
    // restart before there is sound again. One that had already played to its
    // end stays ended: `play()` would take it from the top.
    if (muted) current.current?.pause()
    else if (wanted.current && !current.current?.ended) start(current.current)
  }, [muted])

  // Never leave a track playing after the screen using it unmounts.
  useEffect(() => stop, [stop])

  // Stable identity: callers put these in effect dependency arrays, and a new
  // function every render would restart the track on every keystroke.
  return useMemo(() => ({ play, stop }), [play, stop])
}

export function useSound(muted = false): SoundApi {
  const music = useTrack(muted, true)
  const clue = useTrack(muted, false)
  const isMuted = useRef(muted)
  isMuted.current = muted

  const play = useCallback((id: SoundId) => {
    if (isMuted.current) return
    const audio = element(soundFile[id])
    audio.currentTime = 0
    start(audio)
  }, [])

  return useMemo(
    () => ({
      play,
      playMusic: music.play,
      stopMusic: music.stop,
      playClue: clue.play,
      stopClue: clue.stop,
    }),
    [play, music, clue],
  )
}
