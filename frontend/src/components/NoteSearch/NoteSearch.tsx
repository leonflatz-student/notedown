import { useMemo } from 'react'
import type { Note } from '../../api'
import { displayContent, isStriped, matchesQuery, summarize } from '../../lib/noteDisplay'
import { relativeTime } from '../../lib/relativeTime'
import Icon from '../Icon/Icon'
import './NoteSearch.css'

interface NoteSearchProps {
  notes: Note[]
  query: string
  onQuery(query: string): void
  selectedId: string | null
  onPick(note: Note): void
}

/** A search box above the notes (all of them, or only the matches), most recently changed first. */
export default function NoteSearch({ notes, query, onQuery, selectedId, onPick }: NoteSearchProps) {
  const groups = useMemo(() => {
    const entries = notes
      .filter((n) => matchesQuery(n, query))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      .map((note) => ({ note, ...summarize(displayContent(note)) }))
    return [
      { label: 'Only visible to you', entries: entries.filter((e) => isStriped(e.note)) },
      { label: 'Public', entries: entries.filter((e) => !isStriped(e.note)) },
    ].filter((g) => g.entries.length > 0)
  }, [notes, query])

  return (
    <section className="note-search" aria-label="Notes">
      <label className="search-field" data-tour="search">
        <Icon name="search" size={16} strokeWidth={2} />
        <input
          type="search"
          placeholder="Search notes"
          aria-label="Search notes"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
        />
      </label>
      <div className="search-list">
        {groups.length === 0 && <p className="search-empty">{notes.length === 0 ? 'No notes yet' : 'No matches'}</p>}
        {groups.map(({ label, entries }) => (
          <section key={label} aria-label={label}>
            <h2 className="search-group">
              {label} <span>{entries.length}</span>
            </h2>
            <ul>
              {entries.map(({ note, title, preview }) => (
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
                    <span className="search-preview">{preview || 'No further text'}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </section>
  )
}
