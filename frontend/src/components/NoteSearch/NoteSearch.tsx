import { useMemo } from 'react'
import type { Note } from '../../api'
import { displayContent, firstLine, isStriped } from '../../lib/noteDisplay'
import type { NoteFilter } from '../../lib/noteFilter'
import { relativeTime } from '../../lib/relativeTime'
import FilterMenu from '../FilterMenu/FilterMenu'
import Icon from '../Icon/Icon'
import './NoteSearch.css'

interface NoteSearchProps {
  notes: Note[]
  /** The ids of the notes that pass the search and the filters. */
  matching: ReadonlySet<string>
  query: string
  onQuery(query: string): void
  filter: NoteFilter
  onFilter(filter: NoteFilter): void
  selectedId: string | null
  onPick(note: Note): void
}

/** Search box and filters above the matching notes, most recently changed first. */
export default function NoteSearch({
  notes,
  matching,
  query,
  onQuery,
  filter,
  onFilter,
  selectedId,
  onPick,
}: NoteSearchProps) {
  const entries = useMemo(
    () =>
      notes
        .filter((n) => matching.has(n.id))
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
        .map((note) => ({ note, title: firstLine(displayContent(note)) })),
    [notes, matching],
  )

  return (
    <section className="note-search" aria-label="Notes">
      <div className="search-field" data-tour="search">
        <label>
          <Icon name="search" size={16} strokeWidth={2} />
          <input
            type="search"
            placeholder="Search notes"
            aria-label="Search notes"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
          />
        </label>
        <FilterMenu notes={notes} filter={filter} onFilter={onFilter} />
      </div>
      {entries.length === 0 ? (
        <p className="search-empty">{notes.length === 0 ? 'No notes yet' : 'No matches'}</p>
      ) : (
        <ul className="search-list">
          {entries.map(({ note, title }) => (
            <li key={note.id}>
              <button
                type="button"
                className="search-entry"
                aria-current={note.id === selectedId}
                onClick={() => onPick(note)}
              >
                <span className="search-dot" aria-hidden="true" data-color={note.color} data-striped={isStriped(note)} />
                <span className="search-title">{title}</span>
                <span className="search-time">{relativeTime(note.updatedAt)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
