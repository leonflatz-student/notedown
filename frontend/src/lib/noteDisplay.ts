import type { Note } from '../api'

export type Badge = 'pending' | 'declined' | 'edit pending' | 'edit declined' | 'deletion requested'

/** The revision's text when the caller has an edit revision, otherwise the note's own content. */
export function displayContent(n: Note): string {
  return n.myRevision?.kind === 'edit' ? n.myRevision.content : n.content
}

/** Local notes and notes carrying the caller's revision are drawn striped. */
export function isStriped(n: Note): boolean {
  return n.state === 'local' || n.myRevision !== null
}

export function badgeFor(n: Note): Badge | null {
  if (n.state === 'local') return n.reviewStatus
  const r = n.myRevision
  if (!r) return null
  if (r.kind === 'delete') return r.status === 'pending' ? 'deletion requested' : 'declined'
  return r.status === 'pending' ? 'edit pending' : 'edit declined'
}

/** First non-empty line with Markdown markers stripped; 'Untitled' when there is none. */
export function firstLine(content: string): string {
  for (const raw of content.split(/\r?\n/)) {
    const line = raw
      .replace(/^\s*(?:>\s*)*/, '')
      .replace(/^(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/, '')
      .replace(/^(?:```|~~~)\w*/, '')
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
