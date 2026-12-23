import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { NOTE_COLORS, type NoteColor } from '../../api'
import type { Point } from '../../lib/viewport'
import Icon from '../Icon/Icon'
import './ContextMenu.css'

export type MenuItem =
  | { label: string; onSelect(): void; danger?: boolean }
  | { colors: true; current: NoteColor; onPick(c: NoteColor): void }
  | { retention: true; current: number; onPick(days: number): void }

interface ContextMenuProps {
  /** Screen (viewport) coordinates of the click. */
  at: Point
  items: MenuItem[]
  onClose(): void
}

const EDGE_MARGIN = 8
const FOCUSABLE = 'button'

const RETENTION_CHOICES = [
  { days: 1, short: '1d', long: '1 day' },
  { days: 7, short: '7d', long: '7 days' },
  { days: 30, short: '30d', long: '30 days' },
  { days: 90, short: '90d', long: '90 days' },
  { days: 365, short: '1y', long: '1 year' },
]

function colorName(c: NoteColor): string {
  return c.charAt(0).toUpperCase() + c.slice(1)
}

/** A right-click menu drawn at screen coordinates and kept inside the window. */
export default function ContextMenu({ at, items, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<Point>(at)

  // Closing handlers live in effects that must not re-subscribe when the parent passes a new callback.
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })

  // Measure before paint and shift the menu so it stays fully on screen.
  useLayoutEffect(() => {
    const el = menuRef.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    setPos({
      x: Math.max(EDGE_MARGIN, Math.min(at.x, window.innerWidth - width - EDGE_MARGIN)),
      y: Math.max(EDGE_MARGIN, Math.min(at.y, window.innerHeight - height - EDGE_MARGIN)),
    })
  }, [at, items.length])

  useEffect(() => {
    const menu = menuRef.current
    const previous = document.activeElement
    menu?.querySelector<HTMLElement>(FOCUSABLE)?.focus()

    const close = () => closeRef.current()
    const onPointerDown = (e: PointerEvent) => {
      if (!(e.target instanceof Node && menu?.contains(e.target))) close()
    }
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
      }
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('wheel', close, { capture: true, passive: true })
    window.addEventListener('blur', close)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('wheel', close, true)
      window.removeEventListener('blur', close)
      window.removeEventListener('resize', close)
      // Give focus back unless the user already moved it somewhere else.
      const active = document.activeElement
      if (previous instanceof HTMLElement && previous.isConnected && (active === document.body || menu?.contains(active))) {
        previous.focus()
      }
    }
  }, [])

  const onMenuKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const entries = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE))
    const i = entries.findIndex((el) => el === document.activeElement)
    const go = (next: number) => {
      e.preventDefault()
      entries[(next + entries.length) % entries.length]?.focus()
    }
    switch (e.key) {
      case 'ArrowDown':
        return go(i + 1)
      case 'ArrowUp':
        return go(i < 0 ? -1 : i - 1)
      case 'Home':
        return go(0)
      case 'End':
        return go(-1)
      case 'ArrowRight':
      case 'ArrowLeft': {
        // Inside a row (colors, retention) the horizontal arrows step between its buttons.
        const step = e.key === 'ArrowRight' ? 1 : -1
        const neighbour = entries[i + step]
        const row = entries[i]?.closest('[role="group"]')
        if (row && row === neighbour?.closest('[role="group"]')) go(i + step)
        return
      }
      case 'Tab':
        e.preventDefault() // focus stays in the menu until it closes
    }
  }

  const select = (action: () => void) => {
    action()
    onClose()
  }

  return (
    <div
      ref={menuRef}
      className="context-menu"
      role="menu"
      style={{ left: pos.x, top: pos.y }}
      onKeyDown={onMenuKeyDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((item) =>
        'colors' in item ? (
          <div key="colors" className="swatch-row" role="group" aria-label="Note color">
            {NOTE_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className="swatch"
                tabIndex={-1}
                aria-label={colorName(c)}
                aria-pressed={c === item.current}
                style={{ background: `var(--note-${c})` }}
                onClick={() => select(() => item.onPick(c))}
              />
            ))}
          </div>
        ) : 'retention' in item ? (
          <div key="retention" className="retention-row" role="group" aria-label="Delete after time without changes">
            <span className="retention-label" title="The time restarts with every change">
              <Icon name="clock" size={14} />
              Delete when unchanged for
            </span>
            <div className="retention-choices">
              {RETENTION_CHOICES.map((c) => (
                <button
                  key={c.days}
                  type="button"
                  className="retention-choice"
                  tabIndex={-1}
                  aria-label={c.long}
                  aria-pressed={c.days === item.current}
                  onClick={() => select(() => item.onPick(c.days))}
                >
                  {c.short}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            tabIndex={-1}
            className="menu-item"
            data-danger={item.danger ? '' : undefined}
            onClick={() => select(item.onSelect)}
          >
            {item.label}
          </button>
        ),
      )}
    </div>
  )
}
