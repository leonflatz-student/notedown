const BASE_MS = 1000
const MAX_MS = 30000

/** Delay before retry number `attempt` (0-based): 1s, 2s, 4s, ... capped at 30s. */
export function backoffDelay(attempt: number): number {
  return Math.min(MAX_MS, BASE_MS * 2 ** Math.max(0, attempt))
}

/** Whether a failed request may succeed if repeated: server errors, throttling and timeouts, not other 4xx. */
export function isRetryableStatus(status: number): boolean {
  return status >= 500 || status === 408 || status === 429
}
