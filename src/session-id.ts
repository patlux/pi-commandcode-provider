/** Command Code Provider API session header (https://commandcode.ai/docs/provider). */
export const COMMAND_CODE_SESSION_ID_HEADER = "CommandCode-Session-Id"

function hasCommandCodeSessionId(headers: Record<string, string | null | undefined>): boolean {
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === "commandcode-session-id" && value) return true
  }
  return false
}

/** Ensure the official session header is present; does not override an existing value. */
export function applyCommandCodeSessionHeader(
  headers: Record<string, string | null | undefined>,
  sessionId: string,
): void {
  if (!sessionId || hasCommandCodeSessionId(headers)) return
  headers[COMMAND_CODE_SESSION_ID_HEADER] = sessionId
}

export type SessionHeaderStreamOptions = {
  sessionId?: string
  /** Matches pi-ai `ProviderHeaders` / `SimpleStreamOptions.headers` (null removes a header). */
  headers?: Record<string, string | null>
  apiKey?: string
}

/** Treat empty or whitespace-only ids as absent so compat callers cannot block a fallback. */
export function presentCommandCodeSessionId(sessionId: string | undefined): string | undefined {
  if (typeof sessionId !== "string") return undefined
  const trimmed = sessionId.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

export function pickCommandCodeSessionId(
  optionsSessionId: string | undefined,
  sessionIdFallback: string | undefined,
): string | undefined {
  // Pi's options.sessionId can be a per-request cache key (for example compaction
  // with cacheRetention "none"). Command Code expects one id per conversation.
  return (
    presentCommandCodeSessionId(sessionIdFallback) ?? presentCommandCodeSessionId(optionsSessionId)
  )
}

/** Mirror CommandCode-Session-Id into stream options for compat-registry callers. */
export function withCommandCodeSessionHeaders<O extends SessionHeaderStreamOptions | undefined>(
  options: O,
  sessionIdFallback?: string,
): O {
  const sessionId = pickCommandCodeSessionId(options?.sessionId, sessionIdFallback)
  if (!sessionId) return options
  const headers = { ...(options?.headers ?? {}) }
  applyCommandCodeSessionHeader(headers, sessionId)
  if (!options) return { headers } as O
  return { ...options, headers } as O
}
