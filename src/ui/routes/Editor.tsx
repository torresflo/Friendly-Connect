import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { validateGame, type GameFile, type ValidationIssue } from '@/engine/schema'
import { t, useLang, type MessageKey } from '@/i18n'
import { exportGameFile } from '@/storage/file'
import { saveGame } from '@/storage/library'
import { LanguageSelect } from '../components/LanguageSelect'
import { ClueSetEditor } from '../edit/ClueSetEditor'
import { GameInfo } from '../edit/GameInfo'
import { ValidationPanel } from '../edit/ValidationPanel'
import { VowelsEditor } from '../edit/VowelsEditor'
import { WallEditor } from '../edit/WallEditor'
import styles from './Editor.module.css'

export type Section = ValidationIssue['section']

const SECTIONS: { id: Section; label: MessageKey }[] = [
  { id: 'info', label: 'editor.info.title' },
  { id: 'connections', label: 'round.connections.title' },
  { id: 'sequences', label: 'round.sequences.title' },
  { id: 'walls', label: 'round.wall.title' },
  { id: 'missingVowels', label: 'round.missingVowels.title' },
]

/**
 * Edit mode. The whole game is held in one piece of state and written back to
 * IndexedDB on a debounce, so nothing is ever lost but typing never blocks on
 * a write. Validation runs on every keystroke against the same schema that
 * gates play, so the badge you see is the truth.
 */
export function Editor({
  initialGame,
  onExit,
}: {
  initialGame: GameFile
  onExit: () => void
}) {
  const [game, setGame] = useState(initialGame)
  const [section, setSection] = useState<Section>('info')
  const [saved, setSaved] = useState(true)
  const firstRender = useRef(true)
  // Re-renders this screen when the language changes, and keeps its state.
  useLang()

  const issues = useMemo(() => validateGame(game), [game])

  const issuesBySection = useMemo(() => {
    const map = new Map<Section, number>()
    for (const issue of issues) {
      map.set(issue.section, (map.get(issue.section) ?? 0) + 1)
    }
    return map
  }, [issues])

  /* Autosave. The first render is the load, not an edit. */
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    setSaved(false)
    const timer = setTimeout(() => {
      void saveGame(game).then(() => setSaved(true))
    }, 600)
    return () => clearTimeout(timer)
  }, [game])

  const update = useCallback((mutate: (draft: GameFile) => void) => {
    setGame((current) => {
      const draft = structuredClone(current)
      mutate(draft)
      return draft
    })
  }, [])

  const handleExit = async () => {
    await saveGame(game)
    onExit()
  }

  return (
    <div className={styles.editor}>
      <header className={styles.header}>
        <button type="button" className="btn btn--ghost" onClick={() => void handleExit()}>
          {t('editor.library')}
        </button>
        <h1 className={styles.title}>{game.title || t('library.untitled')}</h1>
        <span className={styles.saveState} data-saved={saved || undefined}>
          {saved ? t('editor.saved') : t('editor.saving')}
        </span>
        <div className="spacer" />
        <LanguageSelect />
        <button type="button" className="btn" onClick={() => exportGameFile(game)}>
          {t('library.export')}
        </button>
      </header>

      <div className={styles.body}>
        <nav className={styles.nav}>
          {SECTIONS.map((entry) => {
            const count = issuesBySection.get(entry.id) ?? 0
            return (
              <button
                key={entry.id}
                type="button"
                className={styles.navItem}
                data-current={section === entry.id || undefined}
                onClick={() => setSection(entry.id)}
              >
                <span>{t(entry.label)}</span>
                <span className={styles.badge} data-ok={count === 0 || undefined}>
                  {count === 0 ? '✓' : count}
                </span>
              </button>
            )
          })}

          <div className="spacer" />

          <ValidationPanel issues={issues} onJump={setSection} />
        </nav>

        <main className={`${styles.pane} scroll`}>
          {section === 'info' && <GameInfo game={game} update={update} />}
          {section === 'connections' && (
            <ClueSetEditor round="connections" game={game} update={update} />
          )}
          {section === 'sequences' && (
            <ClueSetEditor round="sequences" game={game} update={update} />
          )}
          {section === 'walls' && <WallEditor game={game} update={update} />}
          {section === 'missingVowels' && <VowelsEditor game={game} update={update} />}
        </main>
      </div>
    </div>
  )
}

/** The mutation helper every editor section receives. */
export type UpdateFn = (mutate: (draft: GameFile) => void) => void
