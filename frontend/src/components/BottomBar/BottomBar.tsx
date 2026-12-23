import Icon, { type IconName } from '../Icon/Icon'
import './BottomBar.css'

interface BottomBarProps {
  canUndo: boolean
  canRedo: boolean
  onUndo(): void
  onRedo(): void
  onOpenSettings(): void
  onOpenHelp(): void
}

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
    </div>
  )
}
