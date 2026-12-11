import { useCallback, useState, type MouseEvent } from 'react'
import type { Note } from '../../api'
import Canvas from '../../components/Canvas/Canvas'
import BottomBar, { type Mode } from '../../components/BottomBar/BottomBar'
import ContextMenu, { type MenuItem } from '../../components/ContextMenu/ContextMenu'
import Island from '../../components/Island/Island'
import SettingsOverlay from '../../components/SettingsOverlay/SettingsOverlay'
import Sidebar, { SIDEBAR_MAX, SIDEBAR_MIN } from '../../components/Sidebar/Sidebar'
import { useLocalStorage } from '../../hooks/useLocalStorage'
import { useNotes } from '../../hooks/useNotes'
import { useViewport } from '../../hooks/useViewport'
import { screenToCanvas, type Point } from '../../lib/viewport'
import './CanvasPage.css'

const DEFAULT_SIDEBAR_WIDTH = 280

function clampWidth(w: number): number {
  if (!Number.isFinite(w)) return DEFAULT_SIDEBAR_WIDTH
  return Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.round(w)))
}

function parseMode(m: unknown): Mode {
  return m === 'edit' ? 'edit' : 'view'
}

/** Where the menu is drawn (screen) and what it was opened on; items are derived from current state. */
interface MenuState {
  at: Point
  noteId: string | null
  canvasPoint: Point
}

/** A delete request is offered unless one is already waiting for review. */
function canRequestDeletion(n: Note): boolean {
  return n.state === 'global' && (n.myRevision?.kind !== 'delete' || n.myRevision.status === 'declined')
}

export default function CanvasPage() {
  const [storedMode, setMode] = useLocalStorage<Mode>('notedown.mode', 'view')
  const [storedWidth, setSidebarWidth] = useLocalStorage<number>('notedown.sidebarWidth', DEFAULT_SIDEBAR_WIDTH)
  const [settingsOpen, setSettingsOpen] = useState(false)

  const { viewport, panBy, zoomAt, containerRef } = useViewport()
  const { notes, error, createNote, updateLayout, setColor, setContent, deleteNote, withdrawRevision } = useNotes()
  const [menu, setMenu] = useState<MenuState | null>(null)

  const mode = parseMode(storedMode)
  const sidebarWidth = clampWidth(storedWidth)

  const openMenu = (e: MouseEvent, noteId: string | null) => {
    // A focused editor keeps the native menu so copy and paste work.
    if (e.target instanceof HTMLTextAreaElement && document.activeElement === e.target) return
    e.preventDefault()
    const bounds = containerRef.current?.getBoundingClientRect()
    if (!bounds) return
    setMenu({
      at: { x: e.clientX, y: e.clientY },
      noteId,
      canvasPoint: screenToCanvas(viewport, { x: e.clientX - bounds.left, y: e.clientY - bounds.top }),
    })
  }
  const closeMenu = useCallback(() => setMenu(null), [])

  const menuNote = menu?.noteId ? notes.find((n) => n.id === menu.noteId) : undefined
  const menuItems: MenuItem[] = []
  if (menu && (menu.noteId === null || menuNote)) {
    const otherMode: Mode = mode === 'edit' ? 'view' : 'edit'
    const switchMode: MenuItem = { label: `Switch to ${otherMode} mode`, onSelect: () => setMode(otherMode) }
    if (!menuNote) {
      const at = menu.canvasPoint
      menuItems.push({ label: 'New note here', onSelect: () => void createNote(at) }, switchMode)
    } else {
      const id = menuNote.id
      menuItems.push(
        { colors: true, current: menuNote.color, onPick: (c) => setColor(id, c) },
        switchMode,
      )
      if (menuNote.state === 'local') {
        menuItems.push({ label: 'Delete', onSelect: () => deleteNote(id), danger: true })
      } else if (canRequestDeletion(menuNote)) {
        menuItems.push({ label: 'Request deletion', onSelect: () => deleteNote(id), danger: true })
      }
      if (menuNote.myRevision) menuItems.push({ label: 'Discard my changes', onSelect: () => withdrawRevision(id) })
    }
  }

  return (
    <div className="canvas-page" data-mode={mode}>
      <Sidebar width={sidebarWidth} onWidthChange={(w) => setSidebarWidth(clampWidth(w))}>
        <Island title="Notes" />
        <Island title="Overview" />
        <BottomBar mode={mode} onModeChange={setMode} onOpenSettings={() => setSettingsOpen(true)} />
      </Sidebar>
      <Canvas
        notes={notes}
        mode={mode}
        viewport={viewport}
        containerRef={containerRef}
        onPan={panBy}
        onZoomAt={zoomAt}
        dimmed={() => false}
        onContextMenu={openMenu}
        onUpdateLayout={updateLayout}
        onContent={setContent}
      />
      {error && (
        <div className="canvas-error" role="alert">
          {error}
        </div>
      )}
      {menu && menuItems.length > 0 && <ContextMenu at={menu.at} items={menuItems} onClose={closeMenu} />}
      {settingsOpen && <SettingsOverlay onClose={() => setSettingsOpen(false)} />}
    </div>
  )
}
