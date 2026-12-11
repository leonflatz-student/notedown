import { useState } from 'react'
import Canvas from '../../components/Canvas/Canvas'
import BottomBar, { type Mode } from '../../components/BottomBar/BottomBar'
import Island from '../../components/Island/Island'
import SettingsOverlay from '../../components/SettingsOverlay/SettingsOverlay'
import Sidebar, { SIDEBAR_MAX, SIDEBAR_MIN } from '../../components/Sidebar/Sidebar'
import { useLocalStorage } from '../../hooks/useLocalStorage'
import { useNotes } from '../../hooks/useNotes'
import { useViewport } from '../../hooks/useViewport'
import './CanvasPage.css'

const DEFAULT_SIDEBAR_WIDTH = 280

function clampWidth(w: number): number {
  if (!Number.isFinite(w)) return DEFAULT_SIDEBAR_WIDTH
  return Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.round(w)))
}

function parseMode(m: unknown): Mode {
  return m === 'edit' ? 'edit' : 'view'
}

export default function CanvasPage() {
  const [storedMode, setMode] = useLocalStorage<Mode>('notedown.mode', 'view')
  const [storedWidth, setSidebarWidth] = useLocalStorage<number>('notedown.sidebarWidth', DEFAULT_SIDEBAR_WIDTH)
  const [settingsOpen, setSettingsOpen] = useState(false)

  const { viewport, panBy, zoomAt, containerRef } = useViewport()
  const { notes, error, createNote, updateLayout, setContent } = useNotes()

  const mode = parseMode(storedMode)
  const sidebarWidth = clampWidth(storedWidth)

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
        onCreateAt={(at) => void createNote(at)}
        onUpdateLayout={updateLayout}
        onContent={setContent}
      />
      {error && (
        <div className="canvas-error" role="alert">
          {error}
        </div>
      )}
      {settingsOpen && <SettingsOverlay onClose={() => setSettingsOpen(false)} />}
    </div>
  )
}
