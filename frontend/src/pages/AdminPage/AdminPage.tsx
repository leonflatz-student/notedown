import { useCallback, useEffect, useState } from 'react'
import { adminApi, ApiError, type ReviewItem, type ReviewKind } from '../../api'
import Island from '../../components/Island/Island'
import { firstLine } from '../../lib/noteDisplay'
import DiffView from './DiffView'
import './AdminPage.css'

const KIND_LABELS: Record<ReviewKind, string> = { newNote: 'New note', edit: 'Edit', delete: 'Deletion' }

const LOGIN_MESSAGE = 'Login required. Reload to enter admin credentials.'
const CHANGED_MESSAGE = 'This item changed since you opened it'

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
]

function relativeTime(iso: string): string {
  const seconds = (new Date(iso).getTime() - Date.now()) / 1000
  if (!Number.isFinite(seconds)) return ''
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.trunc(seconds / size), unit)
  }
  return rtf.format(0, 'second')
}

function messageFor(e: unknown): string {
  if (e instanceof ApiError && e.status === 401) return LOGIN_MESSAGE
  return e instanceof Error ? e.message : 'Something went wrong'
}

/** The item after the decided one that is still pending, else the nearest one before it, else none. */
function nextSelection(before: ReviewItem[], decidedId: string, after: ReviewItem[]): string | null {
  const present = new Set(after.map((i) => i.id))
  const at = before.findIndex((i) => i.id === decidedId)
  const following = before.slice(at + 1).find((i) => present.has(i.id))
  if (following) return following.id
  const preceding = before.slice(0, Math.max(at, 0)).reverse().find((i) => present.has(i.id))
  return preceding?.id ?? null
}

export default function AdminPage() {
  const [items, setItems] = useState<ReviewItem[]>([])
  const [loaded, setLoaded] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const applyList = useCallback((list: ReviewItem[]) => {
    setItems(list)
    setSelectedId((cur) => (cur !== null && list.some((i) => i.id === cur) ? cur : null))
    setLoaded(true)
    return list
  }, [])

  const applyError = useCallback((e: unknown) => {
    setError(messageFor(e))
    setLoaded(true)
    return null
  }, [])

  /** Fetches the queue and stores it; resolves to the list, or null when the request failed. */
  const reload = useCallback(
    (): Promise<ReviewItem[] | null> => adminApi.reviews().then(applyList, applyError),
    [applyList, applyError],
  )

  useEffect(() => {
    let cancelled = false
    adminApi.reviews().then(
      (list) => !cancelled && applyList(list),
      (e) => !cancelled && applyError(e),
    )
    return () => {
      cancelled = true
    }
  }, [applyList, applyError])

  const selected = items.find((i) => i.id === selectedId) ?? null

  const decide = async (item: ReviewItem, action: 'accept' | 'decline') => {
    setBusy(true)
    setError(null)
    let advance = true
    try {
      await adminApi[action](item.id, item.submittedAt)
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setError(CHANGED_MESSAGE)
        advance = false
      } else if (e instanceof ApiError && e.status === 404) setError('This item is no longer pending')
      else {
        setError(messageFor(e))
        setBusy(false)
        return
      }
    }
    const list = await reload()
    if (advance && list) setSelectedId(nextSelection(items, item.id, list))
    setBusy(false)
  }

  return (
    <div className="admin-page">
      <Island className="admin-list" title={`Review queue (${items.length})`}>
        {error && <p className="admin-error" role="alert">{error}</p>}
        {loaded && items.length === 0 && !error && <p className="admin-empty">Nothing to review</p>}
        <ul>
          {items.map((i) => (
            <li key={i.id}>
              <button
                type="button"
                className={i.id === selectedId ? 'admin-item selected' : 'admin-item'}
                aria-current={i.id === selectedId}
                disabled={busy}
                onClick={() => setSelectedId(i.id)}
              >
                <span className="admin-item-kind">{KIND_LABELS[i.kind]}</span>
                <span className="admin-item-time">{relativeTime(i.submittedAt)}</span>
                <span className="admin-item-chip" aria-hidden="true" style={{ background: `var(--note-${i.color})` }} />
                <span className="admin-item-title">{firstLine(i.proposedContent || i.baseContent || '')}</span>
              </button>
            </li>
          ))}
        </ul>
      </Island>
      <Island className="admin-detail">
        {selected ? (
          <>
            <header className="admin-detail-head">
              <span className="admin-item-chip" aria-hidden="true" style={{ background: `var(--note-${selected.color})` }} />
              <h2>{KIND_LABELS[selected.kind]}</h2>
              <span className="admin-item-time">{relativeTime(selected.submittedAt)}</span>
              <div className="admin-actions">
                <button type="button" className="decline" disabled={busy} onClick={() => void decide(selected, 'decline')}>
                  Decline
                </button>
                <button type="button" className="accept" disabled={busy} onClick={() => void decide(selected, 'accept')}>
                  Accept
                </button>
              </div>
            </header>
            <div className="admin-diff">
              <DiffView base={selected.baseContent ?? ''} proposed={selected.proposedContent} />
            </div>
          </>
        ) : (
          !error && (
            <p className="admin-empty">{items.length === 0 && loaded ? 'Nothing to review' : 'Select an item to review'}</p>
          )
        )}
      </Island>
    </div>
  )
}
