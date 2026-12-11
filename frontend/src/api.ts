export interface Note {
  id: number
  title: string
  content: string
  createdAt: string
  updatedAt: string
}

export interface SaveNote {
  title: string
  content: string
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!res.ok) {
    throw new Error((await res.text()) || `Request failed with status ${res.status}`)
  }
  return res.status === 204 ? (undefined as T) : res.json()
}

export const notesApi = {
  list: () => request<Note[]>('/notes'),
  create: (note: SaveNote) => request<Note>('/notes', { method: 'POST', body: JSON.stringify(note) }),
  update: (id: number, note: SaveNote) =>
    request<Note>(`/notes/${id}`, { method: 'PUT', body: JSON.stringify(note) }),
  remove: (id: number) => request<void>(`/notes/${id}`, { method: 'DELETE' }),
}
