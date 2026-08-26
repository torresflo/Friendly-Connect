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
 * Muting pauses the music rather than forgetting it: the hook remembers what
 * the caller last asked for, so unmuting picks it back up where it was.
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

export type SoundApi = {
  /** Fire and forget - short cues like the buzzer. */
  play: (id: SoundId) => void
  /**
   * Starts a track from the top, stopping whatever was playing.
   *
   * `loop` is for the one round whose length nobody knows in advance: a track
   * is normally as long as the clock it was chosen for, and sudden death has no
   * clock, so its track goes round until the verdict stops it.
   */
  playMusic: (src: string, options?: { loop?: boolean }) => void
  /** Cuts the music off. Nothing else does - a track left alone finishes. */
  stopMusic: () => void
}

export function useSound(muted = false): SoundApi {
  const music = useRef<HTMLAudioElement | null>(null)
  /** Whether the caller wants music sounding, regardless of the mute. */
  const wanted = useRef(false)
  const isMuted = useRef(muted)
  isMuted.current = muted

  const play = useCallback((id: SoundId) => {
    if (isMuted.current) return
    const audio = element(soundFile[id])
    audio.currentTime = 0
    start(audio)
  }, [])

  const stopMusic = useCallback(() => {
    wanted.current = false
    const current = music.current
    if (!current) return
    current.pause()
    current.currentTime = 0
    music.current = null
  }, [])

  const playMusic = useCallback(
    (src: string, options: { loop?: boolean } = {}) => {
      stopMusic()
      wanted.current = true
      const audio = element(src)
      // Set every time: elements are cached by src, so a track that once
      // looped would go on looping for whoever asked for it next.
      audio.loop = options.loop ?? false
      audio.currentTime = 0
      music.current = audio
      if (!isMuted.current) start(audio)
    },
    [stopMusic],
  )

  useEffect(() => {
    // The music survives the mute, so unmuting does not need the round to
    // restart before there is sound again.
    if (muted) music.current?.pause()
    else if (wanted.current) start(music.current)
  }, [muted])

  // Never leave music playing after the screen using it unmounts.
  useEffect(() => stopMusic, [stopMusic])

  // Stable identity: callers put this in effect dependency arrays, and a new
  // object every render would restart the music on every keystroke.
  return useMemo(() => ({ play, playMusic, stopMusic }), [play, playMusic, stopMusic])
}
