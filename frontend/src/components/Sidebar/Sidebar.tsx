import type { PointerEvent, KeyboardEvent, ReactNode } from 'react'
import Icon from '../Icon/Icon'
import './Sidebar.css'

export const SIDEBAR_MIN = 220
export const SIDEBAR_MAX = 480

interface SidebarProps {
  width: number
  onWidthChange(width: number): void
  onOpenSettings(): void
  onOpenHelp(): void
  children?: ReactNode
}

export default function Sidebar({ width, onWidthChange, onOpenSettings, onOpenHelp, children }: SidebarProps) {
  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    document.body.style.userSelect = 'none'
  }

  function onDragEnd() {
    document.body.style.userSelect = ''
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const left = e.currentTarget.parentElement!.getBoundingClientRect().left
    onWidthChange(e.clientX - left)
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'ArrowLeft') onWidthChange(width - 16)
    else if (e.key === 'ArrowRight') onWidthChange(width + 16)
    else return
    e.preventDefault()
  }

  return (
    <aside className="sidebar" style={{ width }}>
      <header className="sidebar-header">
        <img src="/favicon.svg" alt="" width={24} height={24} />
        <span className="sidebar-name">Notedown</span>
        <div className="sidebar-actions" data-tour="help">
          <button type="button" title="Settings" aria-label="Settings" onClick={onOpenSettings}>
            <Icon name="settings" />
          </button>
          <button type="button" title="Help" aria-label="Help" onClick={onOpenHelp}>
            <Icon name="help" />
          </button>
        </div>
      </header>
      {children}
      <div
        className="sidebar-handle"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize sidebar"
        aria-valuemin={SIDEBAR_MIN}
        aria-valuemax={SIDEBAR_MAX}
        aria-valuenow={width}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onLostPointerCapture={onDragEnd}
        onKeyDown={onKeyDown}
      />
    </aside>
  )
}
