import { boundsOf, type Point, type Rect, type Size, type Viewport } from './viewport'

/** Share of the world bounds added on every side. */
export const MINIMAP_PADDING = 0.1

/** Maps canvas (world) coordinates onto a minimap surface: `screen = (world - bounds origin) * scale + offset`. */
export interface MinimapMap {
  bounds: Rect
  scale: number
  offsetX: number
  offsetY: number
}

/** The part of the canvas the screen currently shows. */
export function visibleRect(v: Viewport, screenSize: Size): Rect {
  return { x: v.x, y: v.y, width: screenSize.width / v.zoom, height: screenSize.height / v.zoom }
}

/** The bounds of the notes and the visible rect, grown by `MINIMAP_PADDING` on every side. */
export function worldBounds(notes: Rect[], visible: Rect): Rect {
  const b = boundsOf([...notes, visible])!
  const padX = b.width * MINIMAP_PADDING
  const padY = b.height * MINIMAP_PADDING
  return {
    x: b.x - padX,
    y: b.y - padY,
    width: Math.max(b.width + 2 * padX, 1),
    height: Math.max(b.height + 2 * padY, 1),
  }
}

/** Scales `bounds` uniformly to fit `surface` and centers it. Null while the surface has no area. */
export function fitMap(bounds: Rect, surface: Size): MinimapMap | null {
  if (surface.width <= 0 || surface.height <= 0) return null
  const scale = Math.min(surface.width / bounds.width, surface.height / bounds.height)
  return {
    bounds,
    scale,
    offsetX: (surface.width - bounds.width * scale) / 2,
    offsetY: (surface.height - bounds.height * scale) / 2,
  }
}

export function toMinimap(m: MinimapMap, p: Point): Point {
  return { x: (p.x - m.bounds.x) * m.scale + m.offsetX, y: (p.y - m.bounds.y) * m.scale + m.offsetY }
}

export function toWorld(m: MinimapMap, p: Point): Point {
  return { x: (p.x - m.offsetX) / m.scale + m.bounds.x, y: (p.y - m.offsetY) / m.scale + m.bounds.y }
}

export function rectToMinimap(m: MinimapMap, r: Rect): Rect {
  const p = toMinimap(m, r)
  return { x: p.x, y: p.y, width: r.width * m.scale, height: r.height * m.scale }
}

export function rectToWorld(m: MinimapMap, r: Rect): Rect {
  const p = toWorld(m, r)
  return { x: p.x, y: p.y, width: r.width / m.scale, height: r.height / m.scale }
}
