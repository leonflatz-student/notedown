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

/** The grid cell at the default zoom of canvas and minimap: the minimap is then 10 cells wide. In canvas units. */
function baseCell(screenSize: Size): number {
  return (Math.max(screenSize.width, screenSize.height, 1) * MINIMAP_DEFAULT_SPAN) / GRID_CELLS
}

/**
 * The size of a cell of the grid that canvas and minimap share, in canvas units. It doubles or halves when the cells
 * would get too small or too large on the minimap.
 */
export function gridCell(screenSize: Size, zoom: number, span: number): number {
  return baseCell(screenSize) * 2 ** Math.round(Math.log2(span / (MINIMAP_DEFAULT_SPAN * zoom)))
}

const DOT_SPACING = 24

/** About 24, adjusted so that a grid cell, also a halved or quartered one, holds a whole number of dots. */
export function dotSpacing(screenSize: Size): number {
  const cell = baseCell(screenSize)
  return cell / (4 * Math.max(1, Math.round(cell / (4 * DOT_SPACING))))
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
