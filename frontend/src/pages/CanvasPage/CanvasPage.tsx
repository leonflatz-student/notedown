import { useState } from 'react'
import BottomBar, { type Mode } from '../../components/BottomBar/BottomBar'
import Island from '../../components/Island/Island'
import SettingsOverlay from '../../components/SettingsOverlay/SettingsOverlay'
import Sidebar, { SIDEBAR_MAX, SIDEBAR_MIN } from '../../components/Sidebar/Sidebar'
import { useLocalStorage } from '../../hooks/useLocalStorage'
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

  const mode = parseMode(storedMode)
  const sidebarWidth = clampWidth(storedWidth)

  return (
    <div className="canvas-page" data-mode={mode}>
      <Sidebar width={sidebarWidth} onWidthChange={(w) => setSidebarWidth(clampWidth(w))}>
        <Island title="Notes" />
        <Island title="Overview" />
        <BottomBar mode={mode} onModeChange={setMode} onOpenSettings={() => setSettingsOpen(true)} />
      </Sidebar>
      <Island className="canvas-area" />
      {settingsOpen && <SettingsOverlay onClose={() => setSettingsOpen(false)} />}
    </div>
  )
}
