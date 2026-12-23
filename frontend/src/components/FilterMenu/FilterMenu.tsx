import { useId, useMemo, useRef } from 'react'
import { NOTE_COLORS, type Note } from '../../api'
import { displayContent } from '../../lib/noteDisplay'
import { filterCount, NO_FILTER, tagsOf, type FilterStatus, type NoteFilter } from '../../lib/noteFilter'
import Icon from '../Icon/Icon'
import './FilterMenu.css'

const STATUSES: { status: FilterStatus; label: string }[] = [
  { status: 'public', label: 'Public' },
  { status: 'pending', label: 'In review' },
  { status: 'declined', label: 'Declined' },
]

function toggled<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value]
}

interface FilterMenuProps {
  notes: Note[]
  filter: NoteFilter
  onFilter(filter: NoteFilter): void
}

/** The filter button with its panel. A native popover: it closes on Escape and on a click elsewhere by itself. */
export default function FilterMenu({ notes, filter, onFilter }: FilterMenuProps) {
  const id = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const count = filterCount(filter)

  /** All tags in use, the most common first. Selected ones stay listed, so they can always be switched off. */
  const tags = useMemo(() => {
    const uses = new Map(filter.tags.map((t) => [t, 0]))
    for (const n of notes) for (const t of tagsOf(displayContent(n))) uses.set(t, (uses.get(t) ?? 0) + 1)
    return [...uses].sort(([a, x], [b, y]) => y - x || a.localeCompare(b)).map(([t]) => t)
  }, [notes, filter.tags])

  const place = () => {
    const button = buttonRef.current?.getBoundingClientRect()
    if (!button || !panelRef.current) return
    panelRef.current.style.left = `${button.left}px`
    panelRef.current.style.top = `${button.bottom + 10}px`
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="filter-button"
        popoverTarget={id}
        title="Filter notes"
        aria-label={count > 0 ? `Filter notes, ${count} active` : 'Filter notes'}
        data-active={count > 0}
      >
        <Icon name="filter" size={16} strokeWidth={2} />
        {count > 0 && <span className="filter-count">{count}</span>}
      </button>
      <div
        ref={panelRef}
        id={id}
        popover="auto"
        className="filter-panel"
        role="dialog"
        aria-label="Filter notes"
        onBeforeToggle={(e) => e.newState === 'open' && place()}
      >
        <header>
          <h2>Filters</h2>
          <button type="button" className="filter-clear" disabled={count === 0} onClick={() => onFilter(NO_FILTER)}>
            Clear all
          </button>
        </header>

        <h3>Color</h3>
        <div className="filter-options" role="group" aria-label="Color">
          {NOTE_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className="filter-color"
              data-color={c}
              title={c}
              aria-label={c}
              aria-pressed={filter.colors.includes(c)}
              onClick={() => onFilter({ ...filter, colors: toggled(filter.colors, c) })}
            >
              {filter.colors.includes(c) && <Icon name="check" size={15} strokeWidth={3} />}
            </button>
          ))}
        </div>

        <h3>Status</h3>
        <div className="filter-options" role="group" aria-label="Status">
          {STATUSES.map(({ status, label }) => (
            <button
              key={status}
              type="button"
              className="filter-chip"
              aria-pressed={filter.statuses.includes(status)}
              onClick={() => onFilter({ ...filter, statuses: toggled(filter.statuses, status) })}
            >
              {label}
            </button>
          ))}
        </div>

        {tags.length > 0 && (
          <>
            <h3>Tags</h3>
            <div className="filter-options filter-tags" role="group" aria-label="Tags">
              {tags.map((t) => (
                <button
                  key={t}
                  type="button"
                  className="filter-chip"
                  aria-pressed={filter.tags.includes(t)}
                  onClick={() => onFilter({ ...filter, tags: toggled(filter.tags, t) })}
                >
                  #{t}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  )
}
