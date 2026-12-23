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

/** The non-empty lines with Markdown markers stripped. */
function plainLines(content: string): string[] {
  return content
    .split(/\r?\n/)
    .map((raw) =>
      raw
        .replace(/^\s*(?:>\s*)*/, '')
        .replace(/^(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/, '')
        .replace(/^(?:```|~~~)\w*/, '')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/[*_`~]+/g, '')
        .trim(),
    )
    .filter(Boolean)
}

const PREVIEW_LENGTH = 120

/** The first line as title ('Untitled' when there is none) and the start of the remaining text. */
export function summarize(content: string): { title: string; preview: string } {
  const [title = 'Untitled', ...rest] = plainLines(content)
  // Rules and table separators have no letters or digits and would only be noise.
  const preview = rest.filter((line) => /[\p{L}\p{N}]/u.test(line)).join(' ').slice(0, PREVIEW_LENGTH)
  return { title, preview }
}

export function firstLine(content: string): string {
  return summarize(content).title
}

export function matchesQuery(n: Note, q: string): boolean {
  const needle = q.trim().toLowerCase()
  if (!needle) return true
  return displayContent(n).toLowerCase().includes(needle)
}
