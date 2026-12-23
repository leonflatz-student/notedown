import Icon, { type IconName } from '../Icon/Icon'
import './BottomBar.css'

export type Mode = 'view' | 'edit'

interface BottomBarProps {
  mode: Mode
  onModeChange(mode: Mode): void
  canUndo: boolean
  canRedo: boolean
  onUndo(): void
  onRedo(): void
  onOpenSettings(): void
  onOpenHelp(): void
}

const MODES: { mode: Mode; icon: IconName; label: string }[] = [
  { mode: 'view', icon: 'eye', label: 'View mode' },
  { mode: 'edit', icon: 'pencil', label: 'Edit mode' },
]

export default function BottomBar(p: BottomBarProps) {
  const iconButton = (icon: IconName, label: string, onClick: () => void, disabled = false) => (
    <button type="button" className="icon-button" title={label} aria-label={label} disabled={disabled} onClick={onClick}>
      <Icon name={icon} />
    </button>
  )

  return (
    <div className="bottom-bar">
      <div className="button-group" role="group" aria-label="History" data-tour="history">
        {iconButton('undo', 'Undo (Ctrl+Z)', p.onUndo, !p.canUndo)}
        {iconButton('redo', 'Redo (Ctrl+Y)', p.onRedo, !p.canRedo)}
      </div>

      <div className="button-group" data-tour="help">
        {iconButton('settings', 'Settings', p.onOpenSettings)}
        {iconButton('help', 'Help', p.onOpenHelp)}
      </div>

      <div className="mode-toggle" role="group" aria-label="Mode" data-tour="mode">
        {MODES.map(({ mode, icon, label }) => (
          <button
            key={mode}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={p.mode === mode}
            onClick={() => p.onModeChange(mode)}
          >
            <Icon name={icon} size={16} />
          </button>
        ))}
      </div>
    </div>
  )
}
