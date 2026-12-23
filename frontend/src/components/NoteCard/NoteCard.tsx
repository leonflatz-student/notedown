import { memo, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import type { Note } from '../../api'
import type { Mode } from '../ModeToggle/ModeToggle'
import Icon from '../Icon/Icon'
import Markdown from '../../lib/markdown/Markdown'
import { displayContent, isStriped, statusOf } from '../../lib/noteDisplay'
import { applyGesture, CORNERS, type Gesture } from '../../lib/noteGesture'
import type { Rect } from '../../lib/viewport'
import './NoteCard.css'

/** Mirrors the API's content limit, so an oversized paste is cut instead of failing to save. */
const MAX_CONTENT_LENGTH = 20000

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
  selected: boolean
  /** Focus the text editor (once it is shown), e.g. for a note that was just created. */
  autoFocus: boolean
  /** Called after the editor took the requested focus, so the parent can drop the request. */
  onFocusHandled(): void
  /** Called with the in-progress rect while dragging or resizing. */
  onMove?(id: string, rect: Rect): void
  /** Called once, on pointer-up, with the final rect (only if it changed). */
  onCommitLayout(id: string, rect: Rect): void
  onContent(id: string, text: string): void
  onContextMenu(e: MouseEvent, id: string): void
  /** Called when the card or its editor takes focus. */
  onSelect(id: string): void
}

/** Callbacks take the note id so the parent can pass one stable function to every card; memo then skips
 * re-rendering (and re-parsing Markdown for) cards whose note, mode, zoom and flags are unchanged. */
function NoteCard({
  note,
  mode,
  zoom,
  dimmed,
  selected,
  autoFocus,
  onFocusHandled,
  onMove,
  onCommitLayout,
  onContent,
  onContextMenu,
  onSelect,
}: NoteCardProps) {
  const [draft, setDraft] = useState<Rect | null>(null)
  const drag = useRef<Drag | null>(null)
  const draftRef = useRef<Rect | null>(null)
  const cardRef = useRef<HTMLElement>(null)
  const editorRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!autoFocus || mode !== 'edit') return
    editorRef.current?.focus({ preventScroll: true })
    onFocusHandled()
  }, [autoFocus, mode, onFocusHandled])

  const rect: Rect = draft ?? { x: note.x, y: note.y, width: note.width, height: note.height }
  const status = statusOf(note)

  const start = (gesture: Gesture) => (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    // preventDefault above also stops the browser from moving focus: take it from any editor, so Delete means this card.
    cardRef.current?.focus({ preventScroll: true })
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
    onMove?.(note.id, next)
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
      onCommitLayout(note.id, final)
    }
  }

  const dragProps = {
    onPointerMove: move,
    onPointerUp: end,
    onPointerCancel: end,
    onLostPointerCapture: end,
  }

  return (
    <article
      ref={cardRef}
      tabIndex={-1}
      aria-current={selected}
      className="note-card"
      data-color={note.color}
      data-striped={isStriped(note)}
      data-dimmed={dimmed}
      data-selected={selected}
      onFocus={() => onSelect(note.id)}
      data-dragging={draft !== null}
      style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
      onContextMenu={(e) => {
        e.stopPropagation()
        onContextMenu(e, note.id)
      }}
    >
      <header className="note-header" onPointerDown={start({ kind: 'move' })} {...dragProps}>
        {status && (
          <span className="note-status">
            <Icon name={status.icon} size={13} strokeWidth={2.4} />
            {status.label}
          </span>
        )}
      </header>
      {mode === 'edit' ? (
        <textarea
          ref={editorRef}
          className="note-body note-editor"
          value={displayContent(note)}
          onChange={(e) => onContent(note.id, e.target.value)}
          spellCheck={false}
          maxLength={MAX_CONTENT_LENGTH}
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

export default memo(NoteCard)
