import { useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import type { Note } from '../../api'
import type { Mode } from '../BottomBar/BottomBar'
import Markdown from '../../lib/markdown/Markdown'
import { badgeFor, displayContent, isStriped } from '../../lib/noteDisplay'
import { applyGesture, CORNERS, type Gesture } from '../../lib/noteGesture'
import type { Rect } from '../../lib/viewport'
import './NoteCard.css'

interface Drag {
  gesture: Gesture
  startX: number
  startY: number
  origin: Rect
}

interface NoteCardProps {
  note: Note
  mode: Mode
  zoom: number
  dimmed: boolean
  /** Called with the in-progress rect while dragging or resizing. */
  onMove?(rect: Rect): void
  /** Called once, on pointer-up, with the final rect (only if it changed). */
  onCommitLayout(rect: Rect): void
  onContent(text: string): void
  onContextMenu(e: MouseEvent): void
}

export default function NoteCard({
  note,
  mode,
  zoom,
  dimmed,
  onMove,
  onCommitLayout,
  onContent,
  onContextMenu,
}: NoteCardProps) {
  const [draft, setDraft] = useState<Rect | null>(null)
  const drag = useRef<Drag | null>(null)
  const draftRef = useRef<Rect | null>(null)

  const rect: Rect = draft ?? { x: note.x, y: note.y, width: note.width, height: note.height }
  const badge = badgeFor(note)

  const start = (gesture: Gesture) => (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = {
      gesture,
      startX: e.clientX,
      startY: e.clientY,
      origin: { x: note.x, y: note.y, width: note.width, height: note.height },
    }
  }

  const move = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current
    if (!d) return
    const next = applyGesture(d.gesture, d.origin, (e.clientX - d.startX) / zoom, (e.clientY - d.startY) / zoom)
    draftRef.current = next
    setDraft(next)
    onMove?.(next)
  }

  const end = () => {
    const d = drag.current
    drag.current = null
    if (!d) return
    const final = draftRef.current
    draftRef.current = null
    setDraft(null)
    const o = d.origin
    if (final && (final.x !== o.x || final.y !== o.y || final.width !== o.width || final.height !== o.height)) {
      onCommitLayout(final)
    }
  }

  const dragProps = {
    onPointerMove: move,
    onPointerUp: end,
    onPointerCancel: end,
  }

  return (
    <article
      className="note-card"
      data-color={note.color}
      data-striped={isStriped(note)}
      data-dimmed={dimmed}
      data-dragging={draft !== null}
      style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
      onContextMenu={(e) => {
        e.stopPropagation()
        onContextMenu(e)
      }}
    >
      <header className="note-header" onPointerDown={start({ kind: 'move' })} {...dragProps}>
        {badge && <span className="note-badge">{badge}</span>}
      </header>
      {mode === 'edit' ? (
        <textarea
          className="note-body note-editor"
          value={displayContent(note)}
          onChange={(e) => onContent(e.target.value)}
          spellCheck={false}
          aria-label="Note text"
        />
      ) : (
        <div className="note-body">
          <Markdown source={displayContent(note)} />
        </div>
      )}
      {CORNERS.map((corner) => (
        <div
          key={corner}
          className="note-handle"
          data-corner={corner}
          onPointerDown={start({ kind: 'resize', corner })}
          {...dragProps}
        />
      ))}
    </article>
  )
}
