import Icon from '../Icon/Icon'

interface HistoryButtonsProps {
  canUndo: boolean
  canRedo: boolean
  onUndo(): void
  onRedo(): void
}

export default function HistoryButtons({ canUndo, canRedo, onUndo, onRedo }: HistoryButtonsProps) {
  return (
    <div className="button-bar" role="group" aria-label="History" data-tour="history">
      <button type="button" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!canUndo} onClick={onUndo}>
        <Icon name="undo" size={16} />
      </button>
      <button type="button" title="Redo (Ctrl+Y)" aria-label="Redo" disabled={!canRedo} onClick={onRedo}>
        <Icon name="redo" size={16} />
      </button>
    </div>
  )
}
