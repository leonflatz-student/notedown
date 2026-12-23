import { useMemo } from 'react'
import type { Note } from '../../api'
import { displayContent, firstLine, isStriped, matchesQuery } from '../../lib/noteDisplay'
import Icon from '../Icon/Icon'
import Island from '../Island/Island'
import './SearchIsland.css'

interface SearchIslandProps {
  notes: Note[]
  query: string
  onQuery(query: string): void
  onPick(note: Note): void
}

/** A search box above the list of notes (all of them, or only the matches), most recently changed first. */
export default function SearchIsland({ notes, query, onQuery, onPick }: SearchIslandProps) {
  const entries = useMemo(
    () =>
      notes
        .filter((n) => matchesQuery(n, query))
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
        .map((n) => ({ note: n, title: firstLine(displayContent(n)) })),
    [notes, query],
  )

  return (
    <Island className="search-island" label="Notes">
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
      {entries.length === 0 ? (
        <p className="search-empty">{notes.length === 0 ? 'No notes' : 'No matches'}</p>
      ) : (
        <ul className="search-list">
          {entries.map(({ note, title }) => (
            <li key={note.id}>
              <button type="button" className="search-entry" onClick={() => onPick(note)}>
                <span
                  className="search-dot"
                  aria-hidden="true"
                  data-color={note.color}
                  data-striped={isStriped(note)}
                />
                <span className="search-entry-text">{title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Island>
  )
}
