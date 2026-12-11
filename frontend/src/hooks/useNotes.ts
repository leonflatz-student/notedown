import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ApiError,
  connectNotesHub,
  notesApi,
  type Note,
  type NoteColor,
  type Revision,
} from '../api'
import { backoffDelay, isRetryableStatus } from '../lib/backoff'
import type { Rect } from '../lib/viewport'
import { displayContent } from '../lib/noteDisplay'

const SAVE_DELAY_MS = 400
const NEW_NOTE_SIZE = { width: 260, height: 180 }
const DISCONNECTED = 'Live updates disconnected — reload'
const SAVE_RETRYING = 'Could not save your note — retrying'

/**
 * A content save that is waiting for its debounce timer, is on the wire, or failed. The entry (and with it the
 * typed-text lock) stays until the text is saved or the note goes away, so a failure never loses what was typed.
 */
interface Save {
  timer: number | null
  text: string
  inflight: boolean
  /** The timer fired while a request was in flight; send again when it returns. */
  queued: boolean
  /** null: no failure outstanding. 'retry': network/5xx, resent on a backoff timer. 'rejected': 4xx, resent on the next keystroke. */
  failure: 'retry' | 'rejected' | null
  /** Backoff timer for the next automatic resend. */
  retryTimer: number | null
  /** Consecutive failed attempts, for the backoff delay. */
  attempts: number
  /** The message this save put in the error banner. */
  message: string | null
}

interface MergeOptions {
  /** Hub upserts of global notes carry myRevision: null; the caller's own revision is kept. */
  fromHub: boolean
  /** A content save for this note is pending or in flight: the typed text wins. */
  contentLocked: boolean
  /** A layout/color request for this note is in flight: the optimistic values win. */
  layoutLocked: boolean
}

function mergeNote(existing: Note | undefined, incoming: Note, o: MergeOptions): Note {
  if (!existing) return incoming
  let next = incoming
  if (o.fromHub && incoming.state === 'global' && incoming.myRevision === null) {
    next = { ...next, myRevision: existing.myRevision }
  }
  if (o.layoutLocked) {
    next = {
      ...next,
      x: existing.x,
      y: existing.y,
      width: existing.width,
      height: existing.height,
      color: existing.color,
    }
  }
  if (o.contentLocked) {
    if (incoming.state === 'global') {
      // The typed text is the caller's revision (or, if the note was just accepted, becomes one).
      const mine: Revision =
        existing.state === 'global' && existing.myRevision
          ? existing.myRevision
          : { kind: 'edit', content: existing.content, status: 'pending' }
      next = { ...next, myRevision: mine }
    } else {
      next = { ...next, content: existing.content }
    }
  }
  return next
}

function upsert(list: Note[], note: Note): Note[] {
  const i = list.findIndex((n) => n.id === note.id)
  if (i < 0) return [...list, note]
  const copy = list.slice()
  copy[i] = note
  return copy
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : 'Something went wrong'
}

export function useNotes() {
  const [notes, setNotesState] = useState<Note[]>([])
  const [error, setError] = useState<string | null>(null)
  const notesRef = useRef<Note[]>([])
  const saves = useRef(new Map<string, Save>())
  const layoutBusy = useRef(new Map<string, number>())
  const loadGeneration = useRef(0)
  const loadsInFlight = useRef(0)
  const loadError = useRef<string | null>(null)

  const setNotes = useCallback((next: Note[]) => {
    notesRef.current = next
    setNotesState(next)
  }, [])

  const patchLocal = useCallback(
    (id: string, change: (n: Note) => Note) => {
      setNotes(notesRef.current.map((n) => (n.id === id ? change(n) : n)))
    },
    [setNotes],
  )

  const lockOptions = useCallback(
    (id: string, fromHub: boolean): MergeOptions => ({
      fromHub,
      contentLocked: saves.current.has(id),
      layoutLocked: (layoutBusy.current.get(id) ?? 0) > 0,
    }),
    [],
  )

  const applyIncoming = useCallback(
    (incoming: Note, fromHub: boolean) => {
      const existing = notesRef.current.find((n) => n.id === incoming.id)
      setNotes(upsert(notesRef.current, mergeNote(existing, incoming, lockOptions(incoming.id, fromHub))))
    },
    [setNotes, lockOptions],
  )

  const load = useCallback(async () => {
    const generation = ++loadGeneration.current
    loadsInFlight.current++
    try {
      const list = await notesApi.list()
      if (generation !== loadGeneration.current) return
      const previous = new Map(notesRef.current.map((n) => [n.id, n]))
      setNotes(list.map((n) => mergeNote(previous.get(n.id), n, lockOptions(n.id, false))))
      const stale = loadError.current
      loadError.current = null
      if (stale) setError((e) => (e === stale ? null : e)) // only the message this load itself caused
    } catch (err) {
      if (generation === loadGeneration.current) {
        loadError.current = messageOf(err)
        setError(loadError.current)
      }
    } finally {
      loadsInFlight.current--
    }
  }, [setNotes, lockOptions])

  /**
   * A save or layout request just finished. A list request that started before it may carry older data,
   * so drop its result and, if one was running, start a fresh one that sees the saved state.
   */
  const supersedeLoads = useCallback(() => {
    const running = loadsInFlight.current > 0
    loadGeneration.current++
    if (running) void load()
  }, [load])

  /** After a failed optimistic update: restore server truth, then surface the message. */
  const fail = useCallback(
    async (err: unknown) => {
      await load()
      if (!(err instanceof ApiError && err.status === 404)) setError(messageOf(err))
    },
    [load],
  )

  const cancelSave = useCallback((id: string) => {
    const save = saves.current.get(id)
    if (save?.timer != null) clearTimeout(save.timer)
    if (save?.retryTimer != null) clearTimeout(save.retryTimer)
    saves.current.delete(id)
  }, [])

  const alive = useRef(true)

  const flush = useCallback(
    async function flushNote(id: string, keepalive = false): Promise<void> {
      const save = saves.current.get(id)
      if (!save) return
      if (save.retryTimer != null) clearTimeout(save.retryTimer)
      save.retryTimer = null
      save.timer = null
      if (save.inflight) {
        save.queued = true
        return
      }
      save.inflight = true
      const sent = save.text
      try {
        const res = await notesApi.patch(id, { content: sent }, keepalive ? { keepalive } : undefined)
        if (saves.current.get(id) !== save) return // note deleted or edits discarded meanwhile
        save.inflight = false
        save.failure = null
        save.attempts = 0
        const failed = save.message
        save.message = null
        if (failed) setError((e) => (e === failed ? null : e))
        const more = save.timer !== null || save.queued || save.text !== sent
        if (!more) saves.current.delete(id)
        supersedeLoads() // a list request started before this save must not revert the saved text
        applyIncoming(res, false) // while `more`, the content stays locked to the typed text
        if (more && save.timer === null) {
          save.queued = false
          void flushNote(id)
        }
      } catch (err) {
        if (saves.current.get(id) !== save) return
        save.inflight = false
        if (err instanceof ApiError && err.status === 404) {
          // The note is gone: nothing to keep the text for.
          saves.current.delete(id)
          await fail(err)
          return
        }
        const retryable = !(err instanceof ApiError) || isRetryableStatus(err.status)
        save.failure = retryable ? 'retry' : 'rejected'
        save.message = retryable ? SAVE_RETRYING : messageOf(err)
        setError(save.message)
        if (save.timer !== null || save.queued || save.text !== sent) {
          // The user kept typing during the failed request: send that text now (or when its timer fires).
          if (save.timer === null) {
            save.queued = false
            void flushNote(id)
          }
          return
        }
        // Keep the entry: the text stays locked and is never replaced by a reload.
        if (retryable && alive.current) {
          save.retryTimer = window.setTimeout(() => void flushNote(id), backoffDelay(save.attempts++))
        }
      }
    },
    [applyIncoming, fail, supersedeLoads],
  )

  /** Sends text that is still waiting (debounce, backoff or after a retryable failure) right now. */
  const flushPending = useCallback(
    (keepalive: boolean) => {
      for (const [id, save] of saves.current) {
        // A request already on the wire carries its text; only newer text (timer) needs another one.
        const waiting = save.timer != null || (!save.inflight && (save.queued || save.failure === 'retry'))
        if (waiting) void flush(id, keepalive)
      }
    },
    [flush],
  )

  /** The connection is back, so the API is probably reachable again: resend failed saves without waiting for backoff. */
  const retryFailedSaves = useCallback(() => {
    for (const [id, save] of saves.current) {
      if (save.failure === 'retry' && !save.inflight) void flush(id)
    }
  }, [flush])

  // Hub connection and initial load. The effect is safe to run twice (StrictMode).
  useEffect(() => {
    let cancelled = false
    let retry: number | undefined
    const connection = connectNotesHub({
      onUpserted: (n) => applyIncoming(n, true),
      onDeleted: (id) => {
        cancelSave(id)
        layoutBusy.current.delete(id)
        setNotes(notesRef.current.filter((n) => n.id !== id))
      },
      onRevisionChanged: (noteId, rev) => {
        // While typing, the optimistic revision is the truth; the save's response will follow.
        if (saves.current.has(noteId)) return
        patchLocal(noteId, (n) => ({ ...n, myRevision: rev }))
      },
      onReconnected: () => {
        setError((e) => (e === DISCONNECTED ? null : e)) // leave unrelated errors alone
        retryFailedSaves()
        void load()
      },
      onClosed: () => {
        if (!cancelled) setError(DISCONNECTED)
      },
    })

    let failedStarts = 0
    const start = () => {
      connection
        .start()
        .then(() => {
          if (cancelled || failedStarts === 0) return
          setError((e) => (e === DISCONNECTED ? null : e)) // the API came up late: catch up on what was missed
          retryFailedSaves()
          void load()
        })
        .catch(() => {
          // stop() during negotiation (StrictMode) rejects too; only retry when still mounted.
          if (cancelled) return
          failedStarts++
          retry = window.setTimeout(start, 3000)
        })
    }
    start()
    void load()

    return () => {
      cancelled = true
      clearTimeout(retry)
      connection.stop().catch(() => {})
    }
  }, [applyIncoming, cancelSave, load, patchLocal, retryFailedSaves, setNotes])

  // Send waiting text instead of dropping it when the page goes away. pagehide covers reload and tab close,
  // visibilitychange covers mobile browsers that never fire pagehide; keepalive lets the requests outlive the page.
  useEffect(() => {
    alive.current = true
    const onHide = () => flushPending(true)
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushPending(true)
    }
    window.addEventListener('pagehide', onHide)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', onHide)
      document.removeEventListener('visibilitychange', onVisibility)
      alive.current = false
      flushPending(true)
    }
  }, [flushPending])

  const setContent = useCallback(
    (id: string, text: string) => {
      const note = notesRef.current.find((n) => n.id === id)
      if (!note) return
      patchLocal(id, (n) =>
        n.state === 'global'
          ? { ...n, myRevision: { kind: 'edit', content: text, status: 'pending' } }
          : { ...n, content: text, reviewStatus: text.trim() ? 'pending' : n.reviewStatus },
      )
      let save = saves.current.get(id)
      if (!save) {
        save = { timer: null, text, inflight: false, queued: false, failure: null, retryTimer: null, attempts: 0, message: null }
        saves.current.set(id, save)
      }
      save.text = text
      if (save.timer != null) clearTimeout(save.timer)
      if (save.retryTimer != null) clearTimeout(save.retryTimer) // newer text supersedes the pending resend
      save.retryTimer = null
      save.timer = window.setTimeout(() => void flush(id), SAVE_DELAY_MS)
    },
    [patchLocal, flush],
  )

  const sendLayout = useCallback(
    async (id: string, body: Partial<Rect> & { color?: NoteColor }) => {
      layoutBusy.current.set(id, (layoutBusy.current.get(id) ?? 0) + 1)
      try {
        await notesApi.patch(id, body)
        supersedeLoads()
      } catch (err) {
        await fail(err)
      } finally {
        const left = (layoutBusy.current.get(id) ?? 1) - 1
        if (left > 0) layoutBusy.current.set(id, left)
        else layoutBusy.current.delete(id)
      }
    },
    [fail, supersedeLoads],
  )

  const updateLayout = useCallback(
    (id: string, l: Partial<Rect>) => {
      patchLocal(id, (n) => ({ ...n, ...l }))
      void sendLayout(id, l)
    },
    [patchLocal, sendLayout],
  )

  const setColor = useCallback(
    (id: string, color: NoteColor) => {
      patchLocal(id, (n) => ({ ...n, color }))
      void sendLayout(id, { color })
    },
    [patchLocal, sendLayout],
  )

  const createNote = useCallback(
    async (at: { x: number; y: number }): Promise<Note | undefined> => {
      try {
        const note = await notesApi.create({ ...at, ...NEW_NOTE_SIZE, color: 'yellow', content: '' })
        applyIncoming(note, false)
        return note
      } catch (err) {
        setError(messageOf(err))
        return undefined
      }
    },
    [applyIncoming],
  )

  const deleteNote = useCallback(
    (id: string) => {
      const note = notesRef.current.find((n) => n.id === id)
      if (!note) return
      cancelSave(id) // a late content save would turn the deletion request back into an edit
      if (note.state === 'local') {
        setNotes(notesRef.current.filter((n) => n.id !== id))
      } else {
        patchLocal(id, (n) => ({
          ...n,
          myRevision: { kind: 'delete', content: displayContent(n), status: 'pending' },
        }))
      }
      notesApi
        .remove(id)
        .then((res) => {
          if (res) applyIncoming(res, false)
        })
        .catch((err: unknown) => void fail(err))
    },
    [applyIncoming, cancelSave, fail, patchLocal, setNotes],
  )

  const withdrawRevision = useCallback(
    (id: string) => {
      cancelSave(id) // "discard my changes" also drops text that has not been sent yet
      patchLocal(id, (n) => ({ ...n, myRevision: null }))
      notesApi
        .withdrawRevision(id)
        .then((res) => applyIncoming(res, false))
        .catch((err: unknown) => void fail(err))
    },
    [applyIncoming, cancelSave, fail, patchLocal],
  )

  const dismissError = useCallback(() => setError(null), [])

  return { notes, error, dismissError, createNote, updateLayout, setColor, setContent, deleteNote, withdrawRevision }
}
