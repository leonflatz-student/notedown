import { HubConnectionBuilder, type HubConnection } from '@microsoft/signalr'
import { getClientId } from './clientId'
import { backoffDelay } from './lib/backoff'

export type NoteColor = 'red' | 'orange' | 'yellow' | 'green' | 'blue'
export type NoteState = 'local' | 'global'
export type ReviewStatus = 'pending' | 'declined'
export type RevisionKind = 'edit' | 'delete'
export type ReviewKind = 'newNote' | 'edit' | 'delete'

export const NOTE_COLORS: readonly NoteColor[] = ['red', 'orange', 'yellow', 'green', 'blue']

export interface Revision {
  kind: RevisionKind
  content: string
  status: ReviewStatus
}

export interface Note {
  id: string
  content: string
  color: NoteColor
  x: number
  y: number
  width: number
  height: number
  state: NoteState
  reviewStatus: ReviewStatus | null
  /** The note is deleted after this many days without a change. */
  retentionDays: number
  myRevision: Revision | null
  createdAt: string
  updatedAt: string
}

export interface CreateNote {
  x: number
  y: number
  width: number
  height: number
  color: NoteColor
  content: string
  /** Defaults to 30 on the server. */
  retentionDays?: number
}

export type PatchNote = Partial<CreateNote>

export interface ReviewItem {
  kind: ReviewKind
  id: string
  noteId: string
  color: NoteColor
  baseContent: string | null
  proposedContent: string
  submittedAt: string
}

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

async function errorMessage(res: Response): Promise<string> {
  const fallback = `Request failed with status ${res.status}`
  const text = await res.text().catch(() => '')
  if (!text) return fallback
  try {
    const problem = JSON.parse(text) as { detail?: unknown; title?: unknown }
    if (typeof problem.detail === 'string' && problem.detail) return problem.detail
    if (typeof problem.title === 'string' && problem.title) return problem.title
  } catch {
    // not JSON: use the raw text
  }
  return text
}

/** Sends the request and returns the Response; throws ApiError for non-2xx. */
async function send(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      'X-Client-Id': getClientId(),
      ...init?.headers,
    },
  })
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res))
  return res
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await send(path, init)
  if (res.status === 204) return undefined as T
  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}

export const notesApi = {
  list: () => request<Note[]>('/notes'),
  create: (n: CreateNote) => request<Note>('/notes', { method: 'POST', body: JSON.stringify(n) }),
  /** `keepalive` lets the request outlive the page (tab close, reload); the browser caps such bodies at 64 KB. */
  patch: (id: string, p: PatchNote, options?: { keepalive?: boolean }) =>
    request<Note>(`/notes/${id}`, { method: 'PATCH', body: JSON.stringify(p), keepalive: options?.keepalive }),
  /** Resolves to null when the note was deleted outright (204), or the note carrying a deletion request (202). */
  remove: async (id: string): Promise<Note | null> => {
    const res = await send(`/notes/${id}`, { method: 'DELETE' })
    return res.status === 204 ? null : ((await res.json()) as Note)
  },
  withdrawRevision: (id: string) => request<Note>(`/notes/${id}/revision`, { method: 'DELETE' }),
}

/** This browser's own optional settings. */
export interface Profile {
  email: string | null
}

export const profileApi = {
  get: () => request<Profile>('/profiles/me'),
  /** A null or empty email removes the stored address. */
  save: (p: Profile) => request<Profile>('/profiles/me', { method: 'PUT', body: JSON.stringify(p) }),
}

async function reviewAction(id: string, action: 'accept' | 'decline', submittedAt: string) {
  await send(`/admin/reviews/${id}/${action}`, {
    method: 'POST',
    body: JSON.stringify({ submittedAt }),
  })
}

export const adminApi = {
  reviews: () => request<ReviewItem[]>('/admin/reviews'),
  accept: (id: string, submittedAt: string) => reviewAction(id, 'accept', submittedAt),
  decline: (id: string, submittedAt: string) => reviewAction(id, 'decline', submittedAt),
}

export interface NotesHubHandlers {
  onUpserted(n: Note): void
  onDeleted(id: string): void
  onRevisionChanged(noteId: string, rev: Revision | null): void
  onReconnected(): void
  onClosed?(): void
}

function buildHub(url: string): HubConnection {
  return (
    new HubConnectionBuilder()
      .withUrl(url)
      // Keep trying for as long as the page is open: 1s, 2s, 4s ... up to 30s between attempts.
      .withAutomaticReconnect({ nextRetryDelayInMilliseconds: (ctx) => backoffDelay(ctx.previousRetryCount) })
      .build()
  )
}

/**
 * Builds (but does not start) the admin page's connection, which only says that the queue may have changed. The
 * browser adds the admin login itself, so start it after a successful `adminApi` call.
 */
export function connectAdminHub(onReviewsChanged: () => void): HubConnection {
  const connection = buildHub('/api/admin/hub')
  connection.on('reviewsChanged', onReviewsChanged)
  return connection
}

/** Builds (but does not start) the live-update connection. The caller starts and stops it. */
export function connectNotesHub(h: NotesHubHandlers): HubConnection {
  const connection = buildHub(`/hubs/notes?clientId=${encodeURIComponent(getClientId())}`)
  connection.on('noteUpserted', (n: Note) => h.onUpserted(n))
  connection.on('noteDeleted', (id: string) => h.onDeleted(id))
  connection.on('revisionChanged', (noteId: string, rev: Revision | null) => h.onRevisionChanged(noteId, rev))
  connection.onreconnected(() => h.onReconnected())
  connection.onclose(() => h.onClosed?.())
  return connection
}
