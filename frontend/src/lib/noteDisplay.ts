import type { Note } from '../api'

/** What a note's header says about its review. */
export interface NoteStatus {
  label: string
  icon: 'clock' | 'cross' | 'trash'
}

/** The revision's text when the caller has an edit revision, otherwise the note's own content. */
export function displayContent(n: Note): string {
  return n.myRevision?.kind === 'edit' ? n.myRevision.content : n.content
}

/** Local notes and notes carrying the caller's revision are drawn striped. */
export function isStriped(n: Note): boolean {
  return n.state === 'local' || n.myRevision !== null
}

export function statusOf(n: Note): NoteStatus | null {
  if (n.state === 'local') {
    if (!n.reviewStatus) return null
    return n.reviewStatus === 'pending'
      ? { label: 'Waiting for review', icon: 'clock' }
      : { label: 'Declined', icon: 'cross' }
  }
  const r = n.myRevision
  if (!r) return null
  if (r.kind === 'delete') {
    return r.status === 'pending'
      ? { label: 'Deletion requested', icon: 'trash' }
      : { label: 'Deletion declined', icon: 'cross' }
  }
  return r.status === 'pending'
    ? { label: 'Edit waiting for review', icon: 'clock' }
    : { label: 'Edit declined', icon: 'cross' }
}

/** First non-empty line with Markdown markers stripped; 'Untitled' when there is none. */
export function firstLine(content: string): string {
  for (const raw of content.split(/\r?\n/)) {
    const line = raw
      .replace(/^\s*(?:>\s*)*/, '')
      .replace(/^(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/, '')
      .replace(/^(?:```|~~~)\w*/, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[*_`~]+/g, '')
      .trim()
    if (line) return line
  }
  return 'Untitled'
}

export function matchesQuery(n: Note, q: string): boolean {
  const needle = q.trim().toLowerCase()
  if (!needle) return true
  return displayContent(n).toLowerCase().includes(needle)
}
