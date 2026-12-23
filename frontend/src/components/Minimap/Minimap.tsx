import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import type { Note } from '../../api'
import {
  clampSpan,
  fitMap,
  gridCell,
  MINIMAP_DEFAULT_SPAN,
  rectToMinimap,
  rectToWorld,
  spanBounds,
  toMinimap,
  toWorld,
  visibleRect,
  type MinimapMap,
} from '../../lib/minimap'
import { isStriped } from '../../lib/noteDisplay'
import { wheelZoomFactor, type Point, type Rect, type Size, type Viewport } from '../../lib/viewport'
import './Minimap.css'

/** A pointer that moves less than this many pixels is a click, not a drag. */
const DRAG_THRESHOLD = 4

interface MinimapProps {
  notes: Note[]
  viewport: Viewport
  /** Size of the canvas element in screen pixels. */
  screenSize: Size
  /** Notes for which this returns true are drawn faded (search). */
  dimmed(n: Note): boolean
  onCenter(canvasPoint: Point): void
  /** The canvas rectangle the view should be fitted to. */
  onFit(rect: Rect): void
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function rectBetween(a: Point, b: Point): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) }
}

function px(r: Rect) {
  return { left: r.x, top: r.y, width: r.width, height: r.height }
}

/** The grid is fixed to the canvas, so it moves and zooms with the notes. */
function gridStyle(map: MinimapMap, cell: number) {
  const origin = toMinimap(map, { x: 0, y: 0 })
  const size = cell * map.scale
  return { backgroundSize: `${size}px ${size}px`, backgroundPosition: `${origin.x}px ${origin.y}px` }
}

/**
 * The current view and the notes around it. Click to center, drag to zoom to an area,
 * Ctrl+wheel to zoom the minimap itself.
 */
export default function Minimap({ notes, viewport, screenSize, dimmed, onCenter, onFit }: MinimapProps) {
  const surfaceRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<Size>({ width: 0, height: 0 })
  const dragStart = useRef<Point | null>(null)
  const [span, setSpan] = useState(MINIMAP_DEFAULT_SPAN)
  const [selection, setSelection] = useState<Rect | null>(null)

  useEffect(() => {
    const el = surfaceRef.current
    if (!el) return
    const observer = new ResizeObserver(() => setBox({ width: el.clientWidth, height: el.clientHeight }))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // React's onWheel is passive, but the browser's page zoom has to be prevented.
  useEffect(() => {
    const el = surfaceRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      setSpan((s) => clampSpan(s / wheelZoomFactor(e)))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  const view = visibleRect(viewport, screenSize)
  const map: MinimapMap | null = useMemo(
    () => fitMap(spanBounds(visibleRect(viewport, screenSize), span), box),
    [viewport, screenSize, span, box],
  )

  /** Pointer position inside the surface, clamped to it. */
  function localPoint(e: PointerEvent<HTMLDivElement>): Point {
    const el = e.currentTarget
    const r = el.getBoundingClientRect()
    return {
      x: Math.min(Math.max(e.clientX - r.left - el.clientLeft, 0), box.width),
      y: Math.min(Math.max(e.clientY - r.top - el.clientTop, 0), box.height),
    }
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || !map) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragStart.current = localPoint(e)
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const start = dragStart.current
    if (!start) return
    const p = localPoint(e)
    setSelection(distance(start, p) >= DRAG_THRESHOLD ? rectBetween(start, p) : null)
  }

  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    const start = dragStart.current
    dragStart.current = null
    setSelection(null)
    if (!start || !map) return
    const end = localPoint(e)
    if (distance(start, end) < DRAG_THRESHOLD) {
      onCenter(toWorld(map, end))
      return
    }
    const r = rectBetween(start, end)
    // A sliver in one direction is not a region worth zooming to.
    if (r.width < DRAG_THRESHOLD || r.height < DRAG_THRESHOLD) return
    onFit(rectToWorld(map, r))
  }

  function cancel() {
    dragStart.current = null
    setSelection(null)
  }

  return (
    <section className="minimap" aria-label="Overview">
      <div
        ref={surfaceRef}
        className="minimap-surface"
        data-tour="minimap"
        role="img"
        aria-label="Minimap. Click to center the view, drag to zoom to an area, Ctrl and scroll to zoom the map."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={cancel}
      >
        {map && (
          <>
            <div className="minimap-lit" style={px(rectToMinimap(map, view))} />
            <div className="minimap-grid" style={gridStyle(map, gridCell(map, box, screenSize))} />
          </>
        )}
        {map &&
          notes.map((n) => (
            <div
              key={n.id}
              className="minimap-note"
              data-color={n.color}
              data-striped={isStriped(n)}
              data-dimmed={dimmed(n)}
              style={px(rectToMinimap(map, n))}
            />
          ))}
        {map && <div className="minimap-view" style={px(rectToMinimap(map, view))} />}
        {selection && <div className="minimap-selection" style={px(selection)} />}
      </div>
    </section>
  )
}
