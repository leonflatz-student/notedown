import Icon, { type IconName } from '../Icon/Icon'
import './ModeToggle.css'

export type Mode = 'view' | 'edit'

interface ModeToggleProps {
  mode: Mode
  onModeChange(mode: Mode): void
}

const MODES: { mode: Mode; icon: IconName; label: string }[] = [
  { mode: 'view', icon: 'eye', label: 'View mode' },
  { mode: 'edit', icon: 'pencil', label: 'Edit mode' },
]

export default function ModeToggle({ mode: current, onModeChange }: ModeToggleProps) {
  return (
    <div className="mode-toggle" role="group" aria-label="Mode" data-tour="mode">
      {MODES.map(({ mode, icon, label }) => (
        <button
          key={mode}
          type="button"
          title={label}
          aria-label={label}
          aria-pressed={current === mode}
          onClick={() => onModeChange(mode)}
        >
          <Icon name={icon} size={16} />
        </button>
      ))}
    </div>
  )
}
