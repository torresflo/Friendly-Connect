import { useState, type DragEvent, type ReactNode } from 'react'
import { t } from '@/i18n'
import styles from './edit.module.css'

/**
 * Drag-and-drop reordering for a list, with no dependency. Only the grip is
 * draggable, so text fields inside an item keep working normally. `scope`
 * names the list: a drag carries it as its MIME type, so a clue dragged inside
 * a category is never mistaken for the category itself.
 */
export function useReorder(scope: string, onMove: (from: number, to: number) => void) {
  const type = `application/x-fc-${scope}`
  const [from, setFrom] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)

  const reset = () => {
    setFrom(null)
    setOver(null)
  }

  const itemProps = (index: number) => ({
    onDragOver: (event: DragEvent) => {
      if (from === null || !event.dataTransfer.types.includes(type)) return
      event.preventDefault()
      event.stopPropagation()
      event.dataTransfer.dropEffect = 'move'
      if (over !== index) setOver(index)
    },
    onDrop: (event: DragEvent) => {
      if (from === null || !event.dataTransfer.types.includes(type)) return
      event.preventDefault()
      event.stopPropagation()
      if (from !== index) onMove(from, index)
      reset()
    },
    className:
      (from === index ? styles.dragging : '') +
      ' ' +
      (over === index && from !== null && from !== index ? styles.dropTarget : ''),
  })

  const handle = (index: number, label: string): ReactNode => (
    <span
      className={styles.grip}
      draggable
      role="img"
      aria-label={label}
      title={t('editor.reorder')}
      onDragStart={(event) => {
        event.stopPropagation()
        event.dataTransfer.setData(type, String(index))
        event.dataTransfer.effectAllowed = 'move'
        const item = (event.currentTarget as HTMLElement).closest('[data-reorder-item]')
        if (item) event.dataTransfer.setDragImage(item, 16, 16)
        setFrom(index)
      }}
      onDragEnd={reset}
    >
      ⠿
    </span>
  )

  return { itemProps, handle }
}

/** Moves one element of an array to a new position, in place. */
export function moveItem<T>(list: T[], from: number, to: number) {
  const [item] = list.splice(from, 1)
  if (item !== undefined) list.splice(to, 0, item)
}
