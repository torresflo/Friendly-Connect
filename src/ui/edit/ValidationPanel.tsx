import type { ValidationIssue } from '@/engine/schema'
import type { Section } from '../routes/Editor'
import styles from './edit.module.css'

/**
 * Everything standing between this game and being playable, straight from the
 * schema. Clicking an issue jumps to the section that owns it.
 */
export function ValidationPanel({
  issues,
  onJump,
}: {
  issues: ValidationIssue[]
  onJump: (section: Section) => void
}) {
  if (issues.length === 0) {
    return (
      <div className={styles.validOk}>
        <strong>Ready to play</strong>
        <p className="faint">Every round is complete.</p>
      </div>
    )
  }

  // Duplicate messages are noise - the same missing field often trips several
  // schema rules at once.
  const seen = new Set<string>()
  const unique = issues.filter((issue) => {
    const key = `${issue.section}|${issue.message}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })

  return (
    <div className={styles.validPanel}>
      <p className={styles.validHead}>
        {issues.length} thing{issues.length === 1 ? '' : 's'} to fix
      </p>
      <ul className={`${styles.validList} scroll`}>
        {unique.slice(0, 40).map((issue, index) => (
          <li key={index}>
            <button type="button" onClick={() => onJump(issue.section)}>
              <span className={styles.validPath}>{prettyPath(issue.path)}</span>
              {issue.message}
            </button>
          </li>
        ))}
        {unique.length > 40 && (
          <li className="faint">…and {unique.length - 40} more</li>
        )}
      </ul>
    </div>
  )
}

/** "rounds.connections.2.answer" -> "Connections 3 · answer" */
function prettyPath(path: string): string {
  const parts = path.split('.').filter((part) => part !== 'rounds')
  return parts
    .map((part) => (/^\d+$/.test(part) ? `#${Number(part) + 1}` : part))
    .join(' · ')
}
