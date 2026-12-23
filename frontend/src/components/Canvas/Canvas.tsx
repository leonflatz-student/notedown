import { useCallback, useEffect, useRef, type MouseEvent, type PointerEvent, type ReactNode, type RefObject } from 'react'
import type { Note } from '../../api'
import { DOT_SPACING, GRID_CELL, wheelScale, wheelZoomFactor, type Point, type Rect, type Viewport } from '../../lib/viewport'
import type { Mode } from '../ModeToggle/ModeToggle'
import Island from '../Island/Island'
import NoteCard from '../NoteCard/NoteCard'
import './Canvas.css'

const DOT_RADIUS = 1.2

interface CanvasProps {
  notes: Note[]
  mode: Mode
  viewport: Viewport
  containerRef: RefObject<HTMLDivElement | null>
  onPan(dx: number, dy: number): void
  onZoomAt(screenPoint: Point, factor: number): void
  /** Notes for which this returns true are drawn faded (search). */
  dimmed(n: Note): boolean
  /** The note whose editor should take focus. */
  focusId?: string | null
  onFocusHandled(): void
  /** The active note, if any. */
  selectedId: string | null
  /** Null when the empty canvas was clicked. Must be stable, like the other card callbacks. */
  onSelect(id: string | null): void
  /** `noteId` is null for the empty canvas. */
  onContextMenu?(e: MouseEvent, noteId: string | null): void
  onUpdateLayout(id: string, l: Partial<Rect>): void
  onContent(id: string, text: string): void
  /** Tools that float above the notes. */
  children?: ReactNode
}

function onNote(target: EventTarget): boolean {
  return target instanceof Element && target.closest('.note-card') !== null
}

/** True when the wheel event should scroll a note body or textarea instead of panning the canvas. */
function scrollsInside(target: EventTarget, deltaY: number): boolean {
  const el = target instanceof Element ? target.closest('textarea, .note-body') : null
  if (!el || el.scrollHeight <= el.clientHeight) return false
  return deltaY < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight
}

/** Squared paper: grid lines run along every tenth row of dots and take the place of the dots there. */
function paperStyle({ x, y, zoom }: Viewport) {
  const spacing = DOT_SPACING * zoom
  const cell = GRID_CELL * zoom
  const radius = Math.max(DOT_RADIUS * zoom, 0.6)
  /** Stripes of the given width, centered on the grid lines. */
  const stripes = (direction: string, color: string, width: number) => ({
    image: `linear-gradient(${direction}, ${color} ${width}px, transparent ${width}px)`,
    size: cell,
    shift: Math.floor(width / 2), // whole pixels, or the lines blur
  })
  const cover = 2 * radius + 2
  const layers = [
    stripes('to right', 'var(--grid-line)', 1),
    stripes('to bottom', 'var(--grid-line)', 1),
    // In the color of the paper, to hide the dots under the lines.
    stripes('to right', 'var(--island-bg)', cover),
    stripes('to bottom', 'var(--island-bg)', cover),
    {
      image: `radial-gradient(circle, var(--dot) ${radius}px, transparent ${radius + 0.3}px)`,
      size: spacing,
      shift: spacing / 2, // a dot is in the middle of its tile
    },
  ]
  return {
    backgroundImage: layers.map((l) => l.image).join(),
    backgroundSize: layers.map((l) => `${l.size}px ${l.size}px`).join(),
    backgroundPosition: layers.map((l) => `${-x * zoom - l.shift}px ${-y * zoom - l.shift}px`).join(),
  }
}

export default function Canvas({
  notes,
  mode,
  viewport,
  containerRef,
  onPan,
  onZoomAt,
  dimmed,
  focusId = null,
  onFocusHandled,
  selectedId,
  onSelect,
  onContextMenu,
  onUpdateLayout,
  onContent,
  children,
}: CanvasProps) {
  const panning = useRef<{ x: number; y: number } | null>(null)

  // Stable across renders (the parent's handler may not be), so memoised cards are not invalidated.
  const contextMenuRef = useRef(onContextMenu)
  useEffect(() => {
    contextMenuRef.current = onContextMenu
  })
  const noteContextMenu = useCallback((e: MouseEvent, id: string) => contextMenuRef.current?.(e, id), [])

  // React's onWheel is passive, so preventDefault needs a native non-passive listener.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const handler = (e: WheelEvent) => {
      if (e.ctrlKey) {
        e.preventDefault() // also blocks the browser's page zoom on pinch
        const r = el.getBoundingClientRect()
        onZoomAt({ x: e.clientX - r.left, y: e.clientY - r.top }, wheelZoomFactor(e))
        return
      }
      if (scrollsInside(e.target!, e.deltaY)) return
      e.preventDefault()
      const scale = wheelScale(e)
      onPan(-e.deltaX * scale, -e.deltaY * scale)
    }
    el.addEventListener('wheel', handler, { passive: false })
    return () => el.removeEventListener('wheel', handler)
  }, [containerRef, onPan, onZoomAt])

  const pointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || onNote(e.target)) return
    onSelect(null)
    e.currentTarget.setPointerCapture(e.pointerId)
    panning.current = { x: e.clientX, y: e.clientY }
  }

  const pointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const last = panning.current
    if (!last) return
    onPan(e.clientX - last.x, e.clientY - last.y)
    panning.current = { x: e.clientX, y: e.clientY }
  }

  const stopPanning = () => {
    panning.current = null
  }

  const { x, y, zoom } = viewport

  return (
    <Island className="canvas-area">
      <div
        ref={containerRef}
        className="canvas"
        style={paperStyle(viewport)}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={stopPanning}
        onPointerCancel={stopPanning}
        onLostPointerCapture={stopPanning}
        onContextMenu={(e) => onContextMenu?.(e, null)}
      >
        <div
          className="canvas-layer"
          style={{ transform: `translate(${-x * zoom}px, ${-y * zoom}px) scale(${zoom})` }}
        >
          {notes.map((n) => (
            <NoteCard
              key={n.id}
              note={n}
              mode={mode}
              zoom={zoom}
              dimmed={dimmed(n)}
              selected={n.id === selectedId}
              onSelect={onSelect}
              autoFocus={n.id === focusId}
              onFocusHandled={onFocusHandled}
              onCommitLayout={onUpdateLayout}
              onContent={onContent}
              onContextMenu={noteContextMenu}
            />
          ))}
        </div>
        {notes.length === 0 && <p className="canvas-hint">Right-click to add a note</p>}
      </div>
      {children}
    </Island>
  )
}
