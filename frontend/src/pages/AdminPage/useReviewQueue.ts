import { useCallback, useEffect, useRef, useState } from 'react'
import { adminApi, ApiError, connectAdminHub, type ReviewItem } from '../../api'

/** Typing authors trigger an event per save; one reload per interval is enough. */
const RELOAD_DELAY_MS = 300
const START_RETRY_MS = 3000

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError && e.status === 401) return 'Login required. Reload to enter admin credentials.'
  return e instanceof Error ? e.message : 'Something went wrong'
}

/** The pending items, kept up to date by the admin hub. */
export function useReviewQueue() {
  const [items, setItems] = useState<ReviewItem[]>([])
  const [loaded, setLoaded] = useState(false)
  /** The first load succeeded, so the browser holds valid admin credentials for the hub too. */
  const [authorized, setAuthorized] = useState(false)
  const [live, setLive] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const generation = useRef(0)

  /** Resolves to the list, or null when the request failed. Only the newest request's answer is shown. */
  const reload = useCallback((): Promise<ReviewItem[] | null> => {
    const mine = ++generation.current
    return adminApi.reviews().then(
      (list) => {
        if (mine === generation.current) {
          setItems(list)
          setAuthorized(true)
          setLoaded(true)
        }
        return list
      },
      (e: unknown) => {
        if (mine === generation.current) {
          setError(errorMessage(e))
          setLoaded(true)
        }
        return null
      },
    )
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    if (!authorized) return
    let stopped = false
    let pendingReload: number | undefined
    let retry: number | undefined

    const connection = connectAdminHub(() => {
      pendingReload ??= window.setTimeout(() => {
        pendingReload = undefined
        void reload()
      }, RELOAD_DELAY_MS)
    })
    const onConnected = () => {
      setLive(true)
      void reload() // catch up on what happened while not connected
    }
    connection.onreconnecting(() => setLive(false))
    connection.onreconnected(onConnected)
    connection.onclose(() => setLive(false))

    const start = () => {
      connection.start().then(
        () => !stopped && onConnected(),
        () => {
          if (!stopped) retry = window.setTimeout(start, START_RETRY_MS)
        },
      )
    }
    start()

    return () => {
      stopped = true
      clearTimeout(pendingReload)
      clearTimeout(retry)
      connection.stop().catch(() => {})
    }
  }, [authorized, reload])

  return { items, loaded, live, error, setError, reload }
}
