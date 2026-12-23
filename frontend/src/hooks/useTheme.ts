import { useCallback } from 'react'
import { useLocalStorage } from './useLocalStorage'

export type Theme = 'system' | 'light' | 'dark'

/**
 * The color theme of this browser. `data-theme` on the root element selects it in index.css; the script in
 * index.html sets the attribute from the same localStorage key before the first paint.
 */
export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, store] = useLocalStorage<Theme>('notedown.theme', 'system')
  const setTheme = useCallback(
    (t: Theme) => {
      store(t)
      document.documentElement.dataset.theme = t
    },
    [store],
  )
  return [theme, setTheme]
}
