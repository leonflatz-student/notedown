import { useEffect, useState, type FormEvent } from 'react'
import { profileApi } from '../../api'
import { useTheme, type Theme } from '../../hooks/useTheme'
import Icon, { type IconName } from '../Icon/Icon'
import Modal from '../Modal/Modal'
import './SettingsOverlay.css'

const THEMES: { theme: Theme; label: string; icon: IconName }[] = [
  { theme: 'light', label: 'Light', icon: 'sun' },
  { theme: 'dark', label: 'Dark', icon: 'moon' },
  { theme: 'system', label: 'System', icon: 'monitor' },
]

type Status = { kind: 'loading' | 'idle' | 'saving' | 'saved' } | { kind: 'error'; message: string }

function toError(e: unknown): Status {
  return { kind: 'error', message: e instanceof Error ? e.message : 'Something went wrong' }
}

export default function SettingsOverlay({ onClose }: { onClose(): void }) {
  const [theme, setTheme] = useTheme()
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState<Status>({ kind: 'loading' })

  useEffect(() => {
    let cancelled = false
    profileApi.get().then(
      (p) => {
        if (cancelled) return
        setEmail(p.email ?? '')
        setStatus({ kind: 'idle' })
      },
      (e: unknown) => !cancelled && setStatus(toError(e)),
    )
    return () => {
      cancelled = true
    }
  }, [])

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setStatus({ kind: 'saving' })
    try {
      const saved = await profileApi.save({ email: email.trim() || null })
      setEmail(saved.email ?? '')
      setStatus({ kind: 'saved' })
    } catch (err) {
      setStatus(toError(err))
    }
  }

  const busy = status.kind === 'loading' || status.kind === 'saving'

  return (
    <Modal title="Settings" onClose={onClose}>
      <div className="settings-theme">
        <span id="settings-theme-label">Theme</span>
        <div className="button-bar" role="group" aria-labelledby="settings-theme-label">
          {THEMES.map((t) => (
            <button key={t.theme} type="button" aria-pressed={theme === t.theme} onClick={() => setTheme(t.theme)}>
              <Icon name={t.icon} size={15} />
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <form className="settings-form" onSubmit={(e) => void save(e)}>
        <label htmlFor="settings-email">
          Email <span className="settings-optional">optional</span>
        </label>
        <p id="settings-email-hint">
          For notifications about your notes, which are not available yet. Other people never see it. Leave it empty to
          remove it.
        </p>
        <div className="settings-row">
          <input
            id="settings-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            maxLength={320}
            aria-describedby="settings-email-hint"
            value={email}
            disabled={status.kind === 'loading'}
            onChange={(e) => {
              setEmail(e.target.value)
              setStatus({ kind: 'idle' })
            }}
          />
          <button type="submit" className="button primary" disabled={busy}>
            Save
          </button>
        </div>
        <p className="settings-status" role="status" data-error={status.kind === 'error'}>
          {status.kind === 'saved' && 'Saved'}
          {status.kind === 'error' && status.message}
        </p>
      </form>
    </Modal>
  )
}
