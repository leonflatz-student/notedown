import { useCallback, useState, type MouseEvent } from 'react'
import type { Note } from '../../api'
import Canvas from '../../components/Canvas/Canvas'
import BottomBar, { type Mode } from '../../components/BottomBar/BottomBar'
import ContextMenu, { type MenuItem } from '../../components/ContextMenu/ContextMenu'
import Minimap from '../../components/Minimap/Minimap'
import SearchIsland from '../../components/SearchIsland/SearchIsland'
import SettingsOverlay from '../../components/SettingsOverlay/SettingsOverlay'
import Sidebar, { SIDEBAR_MAX, SIDEBAR_MIN } from '../../components/Sidebar/Sidebar'
import { useLocalStorage } from '../../hooks/useLocalStorage'
import { useNotes } from '../../hooks/useNotes'
import { useViewport } from '../../hooks/useViewport'
import { matchesQuery } from '../../lib/noteDisplay'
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

  const { viewport, size, panBy, zoomAt, centerOn, fitRect, containerRef } = useViewport()
  const { notes, error, dismissError, createNote, updateLayout, setColor, setContent, deleteNote, withdrawRevision } = useNotes()
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [query, setQuery] = useState('')
  const [focusId, setFocusId] = useState<string | null>(null)

  // Stable per query so the memoised note cards only re-render when the match set can change.
  const dimmed = useCallback((n: Note) => !matchesQuery(n, query), [query])
  const pickNote = (n: Note) => centerOn({ x: n.x + n.width / 2, y: n.y + n.height / 2 })

  const mode = parseMode(storedMode)

  const focusHandled = useCallback(() => setFocusId(null), [])

  /** A fresh note is empty, so go straight to typing: edit mode, with the new card's editor focused. */
  const addNote = async (at: Point) => {
    const note = await createNote(at)
    if (!note) return
    setMode('edit')
    setFocusId(note.id)
  }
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
  // The note the menu was opened on is gone (deleted, withdrawn, removed elsewhere): drop the stale state.
  if (menu?.noteId && !menuNote) setMenu(null)
  const menuItems: MenuItem[] = []
  if (menu && (menu.noteId === null || menuNote)) {
    const otherMode: Mode = mode === 'edit' ? 'view' : 'edit'
    const switchMode: MenuItem = { label: `Switch to ${otherMode} mode`, onSelect: () => setMode(otherMode) }
    if (!menuNote) {
      const at = menu.canvasPoint
      menuItems.push({ label: 'New note here', onSelect: () => void addNote(at) }, switchMode)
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
        <SearchIsland notes={notes} query={query} onQuery={setQuery} onPick={pickNote} />
        <Minimap
          notes={notes}
          viewport={viewport}
          screenSize={size}
          dimmed={dimmed}
          onCenter={centerOn}
          onFit={fitRect}
        />
        <BottomBar mode={mode} onModeChange={setMode} onOpenSettings={() => setSettingsOpen(true)} />
      </Sidebar>
      <Canvas
        notes={notes}
        mode={mode}
        viewport={viewport}
        containerRef={containerRef}
        onPan={panBy}
        onZoomAt={zoomAt}
        dimmed={dimmed}
        focusId={focusId}
        onFocusHandled={focusHandled}
        onContextMenu={openMenu}
        onUpdateLayout={updateLayout}
        onContent={setContent}
      />
      {error && (
        <div className="canvas-error" role="alert">
          <span>{error}</span>
          <button type="button" className="canvas-error-dismiss" onClick={dismissError} aria-label="Dismiss error">
            ×
          </button>
        </div>
      )}
      {menu && menuItems.length > 0 && <ContextMenu at={menu.at} items={menuItems} onClose={closeMenu} />}
      {settingsOpen && <SettingsOverlay onClose={() => setSettingsOpen(false)} />}
    </div>
  )
}
