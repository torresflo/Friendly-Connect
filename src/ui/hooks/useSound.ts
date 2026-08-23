import { useCallback, useEffect, useMemo, useRef } from 'react'
import { soundFile, type SoundId } from '@/assets/manifest'

/**
 * Plays the audio files supplied in public/assets/audio. Every call is a no-op
 * when the file is missing or the browser blocks playback, so the app is fully
 * usable before any audio has been added.
 *
 * Muting pauses the theme rather than forgetting it: the hook remembers what
 * the caller last asked for, so unmuting picks the theme back up where it was.
 */

const cache = new Map<SoundId, HTMLAudioElement>()

function element(id: SoundId): HTMLAudioElement {
  const existing = cache.get(id)
  if (existing) return existing
  const audio = new Audio(soundFile[id])
  audio.preload = 'auto'
  cache.set(id, audio)
  return audio
}

/** A missing file rejects here; silence is the correct outcome. */
function start(audio: HTMLAudioElement | null): void {
  void audio?.play().catch(() => {})
}

export type SoundApi = {
  /** Fire and forget - short cues like the buzzer. */
  play: (id: SoundId) => void
  /** Starts a theme from the top, stopping whatever theme was playing. */
  playTheme: (id: SoundId) => void
  /** Holds the theme where it is - used when the clock is paused. */
  pauseTheme: () => void
  /** Picks the theme back up from where pauseTheme left it. */
  resumeTheme: () => void
  stopTheme: () => void
}

export function useSound(muted = false): SoundApi {
  const theme = useRef<HTMLAudioElement | null>(null)
  /** Whether the caller wants the theme sounding, regardless of the mute. */
  const wanted = useRef(false)
  const isMuted = useRef(muted)
  isMuted.current = muted

  const play = useCallback((id: SoundId) => {
    if (isMuted.current) return
    const audio = element(id)
    audio.currentTime = 0
    start(audio)
  }, [])

  const stopTheme = useCallback(() => {
    wanted.current = false
    const current = theme.current
    if (!current) return
    current.pause()
    current.currentTime = 0
    theme.current = null
  }, [])

  const playTheme = useCallback(
    (id: SoundId) => {
      stopTheme()
      wanted.current = true
      const audio = element(id)
      audio.currentTime = 0
      theme.current = audio
      if (!isMuted.current) start(audio)
    },
    [stopTheme],
  )

  const pauseTheme = useCallback(() => {
    wanted.current = false
    theme.current?.pause()
  }, [])

  const resumeTheme = useCallback(() => {
    if (!theme.current) return
    wanted.current = true
    if (!isMuted.current) start(theme.current)
  }, [])

  useEffect(() => {
    // The theme survives the mute, so unmuting does not need the round to
    // restart before there is sound again.
    if (muted) theme.current?.pause()
    else if (wanted.current) start(theme.current)
  }, [muted])

  // Never leave a theme playing after the screen using it unmounts.
  useEffect(() => stopTheme, [stopTheme])

  // Stable identity: callers put this in effect dependency arrays, and a new
  // object every render would restart the theme on every keystroke.
  return useMemo(
    () => ({ play, playTheme, pauseTheme, resumeTheme, stopTheme }),
    [play, playTheme, pauseTheme, resumeTheme, stopTheme],
  )
}
