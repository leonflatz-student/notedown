import { useCallback, useEffect, useMemo, useState, type MouseEvent } from 'react'
import type { Note } from '../../api'
import Canvas from '../../components/Canvas/Canvas'
import ContextMenu, { type MenuItem } from '../../components/ContextMenu/ContextMenu'
import HelpOverlay from '../../components/HelpOverlay/HelpOverlay'
import HistoryButtons from '../../components/HistoryButtons/HistoryButtons'
import Minimap from '../../components/Minimap/Minimap'
import ModeToggle, { type Mode } from '../../components/ModeToggle/ModeToggle'
import NoteSearch from '../../components/NoteSearch/NoteSearch'
import SettingsOverlay from '../../components/SettingsOverlay/SettingsOverlay'
import Sidebar, { SIDEBAR_MAX, SIDEBAR_MIN } from '../../components/Sidebar/Sidebar'
import Tour from '../../components/Tour/Tour'
import { useLocalStorage } from '../../hooks/useLocalStorage'
import { useNoteHistory } from '../../hooks/useNoteHistory'
import { useNotes } from '../../hooks/useNotes'
import { useViewport } from '../../hooks/useViewport'
import { matchesQuery } from '../../lib/noteDisplay'
import { matchesFilter, NO_FILTER } from '../../lib/noteFilter'
import { clampSpan, dotSpacing, gridCell, MINIMAP_DEFAULT_SPAN } from '../../lib/minimap'
import { screenToCanvas, type Point } from '../../lib/viewport'
import './CanvasPage.css'

const DEFAULT_SIDEBAR_WIDTH = 280
const NEW_NOTE = { width: 260, height: 180, color: 'yellow', content: '' } as const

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

/** What is open on top of the page. */
type Overlay = 'settings' | 'help' | 'tour'

/** A private note can always be deleted; for a public one, unless a deletion request is already waiting. */
function canDelete(n: Note): boolean {
  return n.state === 'local' || n.myRevision?.kind !== 'delete' || n.myRevision.status === 'declined'
}

export default function CanvasPage() {
  const [storedMode, setMode] = useLocalStorage<Mode>('notedown.mode', 'view')
  const [storedWidth, setSidebarWidth] = useLocalStorage<number>('notedown.sidebarWidth', DEFAULT_SIDEBAR_WIDTH)
  const [tourDone, setTourDone] = useLocalStorage<boolean>('notedown.tourDone', false)
  const [overlay, setOverlay] = useState<Overlay | null>(tourDone ? null : 'tour')

  const { viewport, size, panBy, zoomAt, centerOn, fitRect, containerRef } = useViewport()
  const [mapSpan, setMapSpan] = useState(MINIMAP_DEFAULT_SPAN)
  const zoomMap = useCallback((factor: number) => setMapSpan((s) => clampSpan(s / factor)), [])
  const cell = gridCell(size, viewport.zoom, mapSpan)
  const noteActions = useNotes()
  const { notes, error, dismissError } = noteActions
  const { createNote, updateSettings, setContent, deleteNote, withdrawRevision, undo, redo, canUndo, canRedo } =
    useNoteHistory(noteActions)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState(NO_FILTER)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [focusId, setFocusId] = useState<string | null>(null)

  // Kept as a set, because the canvas and the minimap ask for every note each time the view moves.
  const matching = useMemo(
    () => new Set(notes.filter((n) => matchesQuery(n, query) && matchesFilter(n, filter)).map((n) => n.id)),
    [notes, query, filter],
  )
  const dimmed = (n: Note) => !matching.has(n.id)
  const pickNote = (n: Note) => {
    centerOn({ x: n.x + n.width / 2, y: n.y + n.height / 2 })
    setSelectedId(n.id)
  }

  const mode = parseMode(storedMode)

  const focusHandled = useCallback(() => setFocusId(null), [])

  /** A fresh note is empty, so go straight to typing: edit mode, with the new card's editor focused. */
  const addNote = async (at: Point) => {
    const note = await createNote({ ...at, ...NEW_NOTE })
    if (!note) return
    setMode('edit')
    setFocusId(note.id)
  }
  const sidebarWidth = clampWidth(storedWidth)

  const openMenu = (e: MouseEvent, noteId: string | null) => {
    if (e.shiftKey) return // the browser's own menu, e.g. for spelling or paste in the editor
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

  const selected = notes.find((n) => n.id === selectedId)
  const shortcutsOn = menu === null && overlay === null
  useEffect(() => {
    if (!shortcutsOn) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest('[popover]')) return // the filter panel has its own keys
      const field = e.target instanceof Element ? e.target.closest('input, textarea') : null
      const key = e.key.toLowerCase()
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === 'z' || key === 'y')) {
        // Note text is part of the history; other fields (search) keep the browser's own undo.
        if (field && !field.matches('.note-editor')) return
        e.preventDefault()
        if (key === 'y' || e.shiftKey) redo()
        else undo()
      } else if (e.key === 'Delete' && !field && selected && canDelete(selected)) {
        e.preventDefault()
        deleteNote(selected.id)
      } else if (e.key === 'Escape') {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        setSelectedId(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [shortcutsOn, selected, deleteNote, undo, redo])

  const closeTour = () => {
    setTourDone(true)
    setOverlay(null)
  }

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
        { colors: true, current: menuNote.color, onPick: (color) => updateSettings(id, { color }) },
        { retention: true, current: menuNote.retentionDays, onPick: (retentionDays) => updateSettings(id, { retentionDays }) },
        switchMode,
      )
      if (canDelete(menuNote)) {
        const label = menuNote.state === 'local' ? 'Delete' : 'Request deletion'
        menuItems.push({ label, onSelect: () => deleteNote(id), danger: true })
      }
      if (menuNote.myRevision) menuItems.push({ label: 'Discard my changes', onSelect: () => withdrawRevision(id) })
    }
  }

  return (
    <div className="canvas-page" data-mode={mode}>
      <Sidebar
        width={sidebarWidth}
        onWidthChange={(w) => setSidebarWidth(clampWidth(w))}
        onOpenSettings={() => setOverlay('settings')}
        onOpenHelp={() => setOverlay('help')}
      >
        <NoteSearch
          notes={notes}
          matching={matching}
          query={query}
          onQuery={setQuery}
          filter={filter}
          onFilter={setFilter}
          selectedId={selectedId}
          onPick={pickNote}
        />
        <Minimap
          notes={notes}
          viewport={viewport}
          screenSize={size}
          span={mapSpan}
          onZoom={zoomMap}
          cell={cell}
          dimmed={dimmed}
          onCenter={centerOn}
          onFit={fitRect}
        />
      </Sidebar>
      <Canvas
        notes={notes}
        mode={mode}
        viewport={viewport}
        cell={cell}
        dots={dotSpacing(size)}
        containerRef={containerRef}
        onPan={panBy}
        onZoomAt={zoomAt}
        dimmed={dimmed}
        focusId={focusId}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onFocusHandled={focusHandled}
        onContextMenu={openMenu}
        onUpdateLayout={updateSettings}
        onContent={setContent}
      >
        <div className="canvas-tools">
          <HistoryButtons canUndo={canUndo} canRedo={canRedo} onUndo={undo} onRedo={redo} />
          <ModeToggle mode={mode} onModeChange={setMode} />
        </div>
      </Canvas>
      {error && (
        <div className="canvas-error" role="alert">
          <span>{error}</span>
          <button type="button" className="canvas-error-dismiss" onClick={dismissError} aria-label="Dismiss error">
            ×
          </button>
        </div>
      )}
      {menu && menuItems.length > 0 && <ContextMenu at={menu.at} items={menuItems} onClose={closeMenu} />}
      {overlay === 'settings' && <SettingsOverlay onClose={() => setOverlay(null)} />}
      {overlay === 'help' && <HelpOverlay onClose={() => setOverlay(null)} onStartTour={() => setOverlay('tour')} />}
      {overlay === 'tour' && <Tour onClose={closeTour} />}
    </div>
  )
}
