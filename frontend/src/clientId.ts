const KEY = 'notedown.clientId'

let cached: string | null = null

/** Anonymous per-browser identity, created on first use and kept in localStorage. */
export function getClientId(): string {
  if (cached) return cached
  let id: string | null = null
  try {
    id = localStorage.getItem(KEY)
  } catch {
    // storage unavailable: fall back to a per-session id below
  }
  if (!id) {
    id = crypto.randomUUID()
    try {
      localStorage.setItem(KEY, id)
    } catch {
      // ignore: id then only lives for this page load
    }
  }
  cached = id
  return id
}
