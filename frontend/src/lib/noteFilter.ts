import type { Note, NoteColor } from '../api'
import { TAG } from './markdown/remarkTags'
import { displayContent, statusOf } from './noteDisplay'

export type FilterStatus = 'public' | 'pending' | 'declined'

/** Within a group any selected value matches; every group with a selection must match. */
export interface NoteFilter {
  colors: readonly NoteColor[]
  statuses: readonly FilterStatus[]
  /** Lower case, without the '#'. */
  tags: readonly string[]
}

export const NO_FILTER: NoteFilter = { colors: [], statuses: [], tags: [] }

export function filterCount(f: NoteFilter): number {
  return f.colors.length + f.statuses.length + f.tags.length
}

function filterStatusOf(n: Note): FilterStatus {
  const status = statusOf(n)
  if (!status) return n.state === 'global' ? 'public' : 'pending' // a new, still empty note is on its way to review
  return status.icon === 'cross' ? 'declined' : 'pending'
}

/** The distinct tags of a note. Like in the rendered note, a '#' inside code is not a tag. */
export function tagsOf(content: string): string[] {
  const text = content.replace(/(```|~~~)[\s\S]*?(\1|$)/g, ' ').replace(/`[^`\n]*`/g, ' ')
  return [...new Set(Array.from(text.matchAll(TAG), (m) => m[2].toLowerCase()))]
}

export function matchesFilter(n: Note, f: NoteFilter): boolean {
  if (f.colors.length > 0 && !f.colors.includes(n.color)) return false
  if (f.statuses.length > 0 && !f.statuses.includes(filterStatusOf(n))) return false
  if (f.tags.length > 0) {
    const tags = tagsOf(displayContent(n))
    if (!f.tags.some((t) => tags.includes(t))) return false
  }
  return true
}
