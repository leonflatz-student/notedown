/** `x`/`y` are the canvas coordinate at the screen origin (top-left of the canvas element). */
export interface Viewport {
  x: number
  y: number
  zoom: number
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface Size {
  width: number
  height: number
}

export interface Point {
  x: number
  y: number
}

export const MIN_ZOOM = 0.2
export const MAX_ZOOM = 3

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

const WHEEL_ZOOM_SPEED = 0.004
const LINE_HEIGHT_PX = 16

/** Wheel distance in pixels for one unit of the event's deltas (some browsers report lines). */
export function wheelScale(e: WheelEvent): number {
  return e.deltaMode === 1 ? LINE_HEIGHT_PX : 1
}

/** The zoom factor for a Ctrl+wheel or pinch event: above 1 zooms in. */
export function wheelZoomFactor(e: WheelEvent): number {
  return Math.exp(-e.deltaY * wheelScale(e) * WHEEL_ZOOM_SPEED)
}

export function screenToCanvas(v: Viewport, p: Point): Point {
  return { x: v.x + p.x / v.zoom, y: v.y + p.y / v.zoom }
}

/** Zooms by `factor` keeping the canvas point under `screenPoint` fixed. */
export function zoomAt(v: Viewport, screenPoint: Point, factor: number): Viewport {
  const zoom = clampZoom(v.zoom * factor)
  const c = screenToCanvas(v, screenPoint)
  return { x: c.x - screenPoint.x / zoom, y: c.y - screenPoint.y / zoom, zoom }
}

/** Pans so `canvasPoint` is in the middle of the screen. */
export function centerOn(v: Viewport, canvasPoint: Point, screenSize: Size): Viewport {
  return {
    x: canvasPoint.x - screenSize.width / 2 / v.zoom,
    y: canvasPoint.y - screenSize.height / 2 / v.zoom,
    zoom: v.zoom,
  }
}

/** The viewport in which `rect` fills the screen (no padding), centered. */
export function fitRect(rect: Rect, screenSize: Size): Viewport {
  const zoom = clampZoom(
    Math.min(screenSize.width / Math.max(rect.width, 1), screenSize.height / Math.max(rect.height, 1)),
  )
  return centerOn({ x: 0, y: 0, zoom }, { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }, screenSize)
}

export function boundsOf(rects: Rect[]): Rect | null {
  if (rects.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const r of rects) {
    minX = Math.min(minX, r.x)
    minY = Math.min(minY, r.y)
    maxX = Math.max(maxX, r.x + r.width)
    maxY = Math.max(maxY, r.y + r.height)
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}
