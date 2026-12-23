import { TIPS } from '../../lib/tips'
import Modal from '../Modal/Modal'
import './HelpOverlay.css'

interface HelpOverlayProps {
  onClose(): void
  onStartTour(): void
}

export default function HelpOverlay({ onClose, onStartTour }: HelpOverlayProps) {
  return (
    <Modal title="Tips" onClose={onClose}>
      <dl className="help-tips">
        {TIPS.map((tip) => (
          <div key={tip.title}>
            <dt>{tip.title}</dt>
            <dd>{tip.text}</dd>
          </div>
        ))}
      </dl>
      <button type="button" className="button primary" onClick={onStartTour}>
        Show me around
      </button>
    </Modal>
  )
}
