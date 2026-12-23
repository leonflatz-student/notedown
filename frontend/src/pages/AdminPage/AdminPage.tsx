import { useMemo, useState } from 'react'
import { adminApi, ApiError, type ReviewItem, type ReviewKind } from '../../api'
import Icon, { type IconName } from '../../components/Icon/Icon'
import Island from '../../components/Island/Island'
import { firstLine } from '../../lib/noteDisplay'
import DiffView from './DiffView'
import { errorMessage, useReviewQueue } from './useReviewQueue'
import './AdminPage.css'

type Action = 'accept' | 'decline'

const KINDS: Record<ReviewKind, { label: string; icon: IconName }> = {
  newNote: { label: 'New note', icon: 'notePlus' },
  edit: { label: 'Edit', icon: 'pencil' },
  delete: { label: 'Deletion', icon: 'trash' },
}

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
  const { items, loaded, live, error, setError, reload } = useReviewQueue()
  /** The item as it was when the admin opened it: what is on screen is exactly what a decision applies to. */
  const [opened, setOpened] = useState<ReviewItem | null>(null)
  /** Checked item ids with their `submittedAt`. An item its author changes afterwards is no longer checked. */
  const [checks, setChecks] = useState<ReadonlyMap<string, string>>(new Map())
  const [busy, setBusy] = useState(false)

  const checked = useMemo(() => items.filter((i) => checks.get(i.id) === i.submittedAt), [items, checks])
  const current = opened && items.find((i) => i.id === opened.id)
  const changed = opened !== null && current != null && current.submittedAt !== opened.submittedAt

  const toggle = (item: ReviewItem, on: boolean) => {
    const next = new Map(checked.map((i) => [i.id, i.submittedAt]))
    if (on) next.set(item.id, item.submittedAt)
    else next.delete(item.id)
    setChecks(next)
  }

  const decide = async (decided: ReviewItem[], action: Action) => {
    setBusy(true)
    setError(null)
    let skipped = 0
    let failure: string | null = null
    for (const item of decided) {
      try {
        await adminApi[action](item.id, item.submittedAt)
      } catch (e) {
        // 409: its author changed it meanwhile. 404: withdrawn, or already decided elsewhere.
        if (e instanceof ApiError && (e.status === 409 || e.status === 404)) skipped++
        else {
          failure = errorMessage(e)
          break
        }
      }
    }
    const before = items
    const list = await reload()
    if (failure) setError(failure)
    else if (skipped > 0) {
      setError(
        decided.length === 1
          ? 'Not applied: this item was changed or withdrawn meanwhile'
          : `${skipped} of ${decided.length} not applied: changed or withdrawn meanwhile`,
      )
    }
    if (list && opened && !list.some((i) => i.id === opened.id)) {
      const next = nextSelection(before, opened.id, list)
      setOpened(list.find((i) => i.id === next) ?? null)
    }
    setBusy(false)
  }

  const actions = (targets: ReviewItem[], disabled: boolean) => (
    <div className="admin-actions">
      <button type="button" className="button decline" disabled={disabled} onClick={() => void decide(targets, 'decline')}>
        <Icon name="cross" size={15} strokeWidth={2.6} />
        Decline
      </button>
      <button type="button" className="button accept" disabled={disabled} onClick={() => void decide(targets, 'accept')}>
        <Icon name="check" size={15} strokeWidth={2.6} />
        Accept
      </button>
    </div>
  )

  return (
    <div className="admin-page">
      <Island className="admin-list" label="Review queue">
        <header className="admin-head">
          <input
            type="checkbox"
            aria-label="Select all"
            title="Select all"
            disabled={busy || items.length === 0}
            checked={items.length > 0 && checked.length === items.length}
            ref={(el) => {
              if (el) el.indeterminate = checked.length > 0 && checked.length < items.length
            }}
            onChange={(e) => setChecks(new Map(e.target.checked ? items.map((i) => [i.id, i.submittedAt]) : []))}
          />
          {checked.length > 0 ? (
            <>
              <span className="admin-selected">{checked.length} selected</span>
              {actions(checked, busy)}
            </>
          ) : (
            <>
              <h1>Review queue</h1>
              <span className="admin-count">{items.length}</span>
              <span className="admin-live" data-live={live} role="status" title={live ? 'The queue updates by itself' : 'Trying to connect'}>
                {live ? 'Live' : 'Offline'}
              </span>
            </>
          )}
        </header>
        {error && <p className="admin-error" role="alert">{error}</p>}
        {loaded && items.length === 0 && !error && <p className="admin-empty">Nothing to review</p>}
        <ul>
          {items.map((i) => {
            const title = firstLine(i.proposedContent || i.baseContent || '')
            return (
              <li key={i.id} className="admin-item" data-selected={i.id === opened?.id}>
                <input
                  type="checkbox"
                  aria-label={`Select ${title}`}
                  disabled={busy}
                  checked={checks.get(i.id) === i.submittedAt}
                  onChange={(e) => toggle(i, e.target.checked)}
                />
                <button type="button" aria-current={i.id === opened?.id} disabled={busy} onClick={() => setOpened(i)}>
                  <span
                    className="admin-kind-icon"
                    data-color={i.color}
                    role="img"
                    aria-label={KINDS[i.kind].label}
                    title={KINDS[i.kind].label}
                  >
                    <Icon name={KINDS[i.kind].icon} size={15} strokeWidth={2} />
                  </span>
                  <span className="admin-item-title">{title}</span>
                  <span className="admin-item-time">{relativeTime(i.submittedAt)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </Island>
      <Island className="admin-detail" label="Selected item">
        {opened && current ? (
          <>
            <header className="admin-head">
              <span className="admin-kind-tag" data-color={opened.color}>
                <Icon name={KINDS[opened.kind].icon} size={14} strokeWidth={2.2} />
                {KINDS[opened.kind].label}
              </span>
              <span className="admin-item-time">{relativeTime(opened.submittedAt)}</span>
              {actions([opened], busy || changed)}
            </header>
            {changed && (
              <div className="admin-changed" role="status">
                The author changed this since you opened it.
                <button type="button" className="button" onClick={() => setOpened(current)}>
                  Show latest
                </button>
              </div>
            )}
            <div className="admin-diff">
              <DiffView base={opened.baseContent ?? ''} proposed={opened.proposedContent} />
            </div>
          </>
        ) : (
          loaded && items.length > 0 && <p className="admin-empty">Select an item to review</p>
        )}
      </Island>
    </div>
  )
}
