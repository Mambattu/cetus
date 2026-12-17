// Expire intents per WebContents so later loads cannot inherit them; consume supports one-shot matches.
export function createWebContentsTimedFlag(defaultDurationMs = 10_000): {
  mark: (webContentsId: number, durationMs?: number, intent?: () => void) => void
  clear: (webContentsId?: number) => void
  matches: (webContentsId: number, options?: { consume?: boolean }) => boolean
  /** Consumes a match and returns the intent it was marked with. */
  take: (webContentsId: number) => (() => void) | undefined
} {
  let state: { webContentsId: number; until: number; intent?: () => void } | null = null
  const matches = (webContentsId: number, options?: { consume?: boolean }): boolean => {
    if (!state || Date.now() > state.until) {
      state = null
      return false
    }
    if (state.webContentsId !== webContentsId) {
      return false
    }
    if (options?.consume) {
      state = null
    }
    return true
  }
  return {
    mark(webContentsId, durationMs = defaultDurationMs, intent) {
      state = { webContentsId, until: Date.now() + durationMs, intent }
    },
    clear(webContentsId) {
      if (webContentsId === undefined || state?.webContentsId === webContentsId) {
        state = null
      }
    },
    matches,
    take(webContentsId) {
      const intent = state?.intent
      return matches(webContentsId, { consume: true }) ? intent : undefined
    }
  }
}
