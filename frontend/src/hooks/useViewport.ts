import { useCallback, useEffect, useRef, useState } from 'react'
import {
  centerOn as centerOnFn,
  fitRect as fitRectFn,
  zoomAt as zoomAtFn,
  type Point,
  type Rect,
  type Size,
  type Viewport,
} from '../lib/viewport'

const INITIAL: Viewport = { x: 0, y: 0, zoom: 1 }

/** Pan/zoom state for the canvas element referenced by `containerRef`. */
export function useViewport() {
  const containerRef = useRef<HTMLDivElement>(null)
  const [viewport, setViewport] = useState<Viewport>(INITIAL)
  const [size, setSize] = useState<Size>({ width: 0, height: 0 })
  const sizeRef = useRef(size)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const observer = new ResizeObserver(() => {
      const next = { width: el.clientWidth, height: el.clientHeight }
      sizeRef.current = next
      setSize(next)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const panBy = useCallback((dx: number, dy: number) => {
    setViewport((v) => ({ ...v, x: v.x - dx / v.zoom, y: v.y - dy / v.zoom }))
  }, [])

  const zoomAt = useCallback((screenPoint: Point, factor: number) => {
    setViewport((v) => zoomAtFn(v, screenPoint, factor))
  }, [])

  const centerOn = useCallback((canvasPoint: Point) => {
    setViewport((v) => centerOnFn(v, canvasPoint, sizeRef.current))
  }, [])

  const fitRect = useCallback((rect: Rect) => {
    setViewport(fitRectFn(rect, sizeRef.current))
  }, [])

  return { viewport, setViewport, size, panBy, zoomAt, centerOn, fitRect, containerRef }
}
