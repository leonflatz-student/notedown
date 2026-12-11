import type { Rect } from './viewport'

export const MIN_WIDTH = 160
export const MAX_WIDTH = 2000
export const MIN_HEIGHT = 100
export const MAX_HEIGHT = 2000

export type Corner = 'nw' | 'ne' | 'sw' | 'se'
export type Gesture = { kind: 'move' } | { kind: 'resize'; corner: Corner }

export const CORNERS: readonly Corner[] = ['nw', 'ne', 'sw', 'se']

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** The rect after dragging by (dx, dy) canvas units. Resizing keeps the opposite corner fixed. */
export function applyGesture(g: Gesture, o: Rect, dx: number, dy: number): Rect {
  if (g.kind === 'move') return { ...o, x: o.x + dx, y: o.y + dy }
  const west = g.corner === 'nw' || g.corner === 'sw'
  const north = g.corner === 'nw' || g.corner === 'ne'
  const width = clamp(west ? o.width - dx : o.width + dx, MIN_WIDTH, MAX_WIDTH)
  const height = clamp(north ? o.height - dy : o.height + dy, MIN_HEIGHT, MAX_HEIGHT)
  return {
    x: west ? o.x + o.width - width : o.x,
    y: north ? o.y + o.height - height : o.y,
    width,
    height,
  }
}
