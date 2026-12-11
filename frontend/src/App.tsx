import { useEffect, useState, type FormEvent } from 'react'
import { notesApi, type Note } from './api'
import './App.css'

function App() {
  const [notes, setNotes] = useState<Note[]>([])
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function loadNotes() {
    try {
      setNotes(await notesApi.list())
      setError(null)
    } catch (e) {
      setError(`Could not load notes. Is the API running? (${(e as Error).message})`)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadNotes()
  }, [])

  function resetForm() {
    setTitle('')
    setContent('')
    setEditingId(null)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    try {
      if (editingId === null) {
        await notesApi.create({ title, content })
      } else {
        await notesApi.update(editingId, { title, content })
      }
      resetForm()
      await loadNotes()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  function startEdit(note: Note) {
    setEditingId(note.id)
    setTitle(note.title)
    setContent(note.content)
  }

  async function handleDelete(id: number) {
    try {
      await notesApi.remove(id)
      if (editingId === id) resetForm()
      await loadNotes()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <main className="app">
      <h1>Notedown</h1>

      <form className="note-form" onSubmit={handleSubmit}>
        <input
          placeholder="Title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={200}
          required
        />
        <textarea
          placeholder="Write something..."
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={4}
        />
        <div className="actions">
          <button type="submit">{editingId === null ? 'Add note' : 'Save changes'}</button>
          {editingId !== null && (
            <button type="button" className="secondary" onClick={resetForm}>
              Cancel
            </button>
          )}
        </div>
      </form>

      {error && <p className="error">{error}</p>}

      {loading ? (
        <p>Loading...</p>
      ) : notes.length === 0 ? (
        <p className="empty">No notes yet. Add your first one above.</p>
      ) : (
        <ul className="notes">
          {notes.map((note) => (
            <li key={note.id} className="note">
              <h2>{note.title}</h2>
              {note.content && <p>{note.content}</p>}
              <small>Updated {new Date(note.updatedAt).toLocaleString()}</small>
              <div className="actions">
                <button className="secondary" onClick={() => startEdit(note)}>
                  Edit
                </button>
                <button className="danger" onClick={() => handleDelete(note.id)}>
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}

export default App
