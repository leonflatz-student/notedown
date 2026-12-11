import { useEffect } from 'react'
import Island from '../Island/Island'
import './SettingsOverlay.css'

interface SettingsOverlayProps {
  onClose(): void
}

export default function SettingsOverlay({ onClose }: SettingsOverlayProps) {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div className="settings-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <Island className="settings-island">
        <div role="dialog" aria-modal="true" aria-labelledby="settings-heading">
          <h2 id="settings-heading">Settings</h2>
        </div>
      </Island>
    </div>
  )
}
