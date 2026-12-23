import { useCallback, useRef, useState } from 'react'
import type { CreateNote, Note } from '../api'
import { displayContent } from '../lib/noteDisplay'
import type { NoteSettings, useNotes } from './useNotes'

const LIMIT = 100
/** Typing in one note without a pause this long is undone in one step. */
const TYPING_PAUSE_MS = 800

const SETTINGS = ['x', 'y', 'width', 'height', 'color', 'retentionDays'] as const satisfies (keyof NoteSettings)[]

/** One change by the user, as the note before and after it. Null: the note did not exist (or no longer does). */
interface Entry {
  id: string
  before: Note | null
  after: Note | null
  /** When text was last typed into this entry; null for every other change. */
  typedAt: number | null
}

type Outcome = 'done' | 'gone' | 'failed'
type NoteActions = Pick<
  ReturnType<typeof useNotes>,
  'getNote' | 'createNote' | 'updateSettings' | 'setContent' | 'deleteNote' | 'withdrawRevision'
>

/** The settings that differ between the two notes, with `to`'s values. */
function changedSettings(from: Note, to: Note): Partial<NoteSettings> {
  return Object.fromEntries(SETTINGS.filter((k) => from[k] !== to[k]).map((k) => [k, to[k]]))
}

function sameText(a: Note, b: Note): boolean {
  return displayContent(a) === displayContent(b) && a.myRevision?.kind === b.myRevision?.kind
}

function toCreate(n: Note): CreateNote {
  const { x, y, width, height, color, retentionDays } = n
  return { x, y, width, height, color, retentionDays, content: displayContent(n) }
}

/**
 * Wraps the note actions so this browser's own changes can be undone. Undo only touches what the change touched,
 * through the same actions a user has, so other people's changes and the review rules are unaffected.
 */
export function useNoteHistory(actions: NoteActions) {
  const { getNote, createNote, updateSettings, setContent, deleteNote, withdrawRevision } = actions
  const undoStack = useRef<Entry[]>([])
  const redoStack = useRef<Entry[]>([])
  /** A deleted note comes back under a new id; older entries still name the old one. */
  const newIds = useRef(new Map<string, string>())
  const busy = useRef(false)
  const [can, setCan] = useState({ undo: false, redo: false })

  const refresh = useCallback(() => {
    setCan({ undo: undoStack.current.length > 0, redo: redoStack.current.length > 0 })
  }, [])

  const push = useCallback(
    (entry: Entry) => {
      undoStack.current = [...undoStack.current, entry].slice(-LIMIT)
      redoStack.current = []
      refresh()
    },
    [refresh],
  )

  /** Runs an action that changes the note synchronously (all of them are optimistic) and records what it did. */
  const track = useCallback(
    (id: string, action: () => void) => {
      const before = getNote(id)
      action()
      const after = getNote(id) ?? null
      if (before && before !== after) push({ id, before, after, typedAt: null })
    },
    [getNote, push],
  )

  const type = useCallback(
    (id: string, text: string) => {
      const before = getNote(id)
      setContent(id, text)
      const after = getNote(id)
      if (!before || !after) return
      const now = Date.now()
      const last = undoStack.current.at(-1)
      const continues =
        redoStack.current.length === 0 && last?.id === id && last.typedAt !== null && now - last.typedAt < TYPING_PAUSE_MS
      if (continues) undoStack.current = [...undoStack.current.slice(0, -1), { ...last, after, typedAt: now }]
      else push({ id, before, after, typedAt: now })
    },
    [getNote, push, setContent],
  )

  const create = useCallback(
    async (n: CreateNote) => {
      const note = await createNote(n)
      if (note) push({ id: note.id, before: null, after: note, typedAt: null })
      return note
    },
    [createNote, push],
  )

  const restore = useCallback(
    async (entryId: string, from: Note | null, to: Note | null): Promise<Outcome> => {
      let id = entryId
      for (let next = newIds.current.get(id); next; next = newIds.current.get(id)) id = next
      const current = getNote(id)

      if (!to) {
        // Undoing a creation. Once accepted, the note belongs to everyone and only a deletion request can remove it.
        if (current?.state !== 'local') return 'gone'
        deleteNote(id)
        return 'done'
      }
      if (!from) {
        if (current) return 'gone'
        const created = await createNote(toCreate(to))
        if (!created) return 'failed'
        newIds.current.set(id, created.id)
        return 'done'
      }
      if (!current) return 'gone' // deleted elsewhere

      const settings = changedSettings(from, to)
      if (Object.keys(settings).length > 0) void updateSettings(id, settings)
      if (!sameText(from, to)) {
        if (current.state === 'global' && to.state === 'global' && to.myRevision === null) withdrawRevision(id)
        else if (current.state === 'global' && to.myRevision?.kind === 'delete') deleteNote(id)
        else setContent(id, displayContent(to))
      }
      return 'done'
    },
    [createNote, deleteNote, getNote, setContent, updateSettings, withdrawRevision],
  )

  const step = useCallback(
    async (direction: 'undo' | 'redo') => {
      if (busy.current) return
      busy.current = true
      const [source, target] = direction === 'undo' ? [undoStack, redoStack] : [redoStack, undoStack]
      try {
        for (let entry = source.current.at(-1); entry; entry = source.current.at(-1)) {
          const [from, to] = direction === 'undo' ? [entry.after, entry.before] : [entry.before, entry.after]
          const outcome = await restore(entry.id, from, to)
          if (outcome === 'failed') return // keep the entry; the error is on screen
          source.current = source.current.slice(0, -1)
          if (outcome === 'gone') continue // nothing left to change: go on with the next one
          target.current = [...target.current, { ...entry, typedAt: null }]
          return
        }
      } finally {
        busy.current = false
        refresh()
      }
    },
    [refresh, restore],
  )

  return {
    canUndo: can.undo,
    canRedo: can.redo,
    undo: useCallback(() => void step('undo'), [step]),
    redo: useCallback(() => void step('redo'), [step]),
    createNote: create,
    setContent: type,
    updateSettings: useCallback(
      (id: string, change: Partial<NoteSettings>) => track(id, () => void updateSettings(id, change)),
      [track, updateSettings],
    ),
    deleteNote: useCallback((id: string) => track(id, () => deleteNote(id)), [deleteNote, track]),
    withdrawRevision: useCallback((id: string) => track(id, () => withdrawRevision(id)), [track, withdrawRevision]),
  }
}
