import type { Point, Rect, Size, Viewport } from './viewport'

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

/** The minimap shows this many times the width and height of the screen by default. */
export const MINIMAP_DEFAULT_SPAN = 1.8
const MIN_SPAN = 1
const MAX_SPAN = 30

export function clampSpan(span: number): number {
  return Math.min(MAX_SPAN, Math.max(MIN_SPAN, span))
}

/** The area `span` times as wide and high as `visible`, around the same center. */
export function spanBounds(visible: Rect, span: number): Rect {
  const width = Math.max(visible.width * span, 1)
  const height = Math.max(visible.height * span, 1)
  return {
    x: visible.x + (visible.width - width) / 2,
    y: visible.y + (visible.height - height) / 2,
    width,
    height,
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

const GRID_CELLS = 10

/**
 * The size of a grid cell in canvas units: 10 cells across at the default zoom of canvas and minimap. The grid scales
 * with the map; the cells double or halve when they would get too small or too large.
 */
export function gridCell(m: MinimapMap, surface: Size, screenSize: Size): number {
  const base = (Math.max(screenSize.width, screenSize.height, 1) * MINIMAP_DEFAULT_SPAN) / GRID_CELLS
  const across = Math.max(surface.width, surface.height) / m.scale
  return base * 2 ** Math.round(Math.log2(across / (GRID_CELLS * base)))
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
