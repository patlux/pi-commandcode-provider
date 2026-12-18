/** Command Code Provider API session header (https://commandcode.ai/docs/provider). */
import { randomUUID } from "node:crypto"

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
  /** When `"none"`, pi may pass a one-off options.sessionId for cache routing. */
  cacheRetention?: string
  /** Matches pi-ai `ProviderHeaders` / `SimpleStreamOptions.headers` (null removes a header). */
  headers?: Record<string, string | null>
}

/** Tracked pi conversation id plus a cached bootstrap id for pre-tracking compat calls. */
export type CommandCodeSessionHeaderState = {
  trackedPiSessionId?: string
  bootstrapSessionId?: string
  /** Injectable for tests; defaults to {@link randomUUID}. */
  createBootstrapId?: () => string
  /** When set, overrides {@link trackedPiSessionId} with the active pi session manager id. */
  readPiSessionId?: () => string | undefined
}

/** Treat empty or whitespace-only ids as absent so compat callers cannot block a fallback. */
export function presentCommandCodeSessionId(sessionId: string | undefined): string | undefined {
  if (typeof sessionId !== "string") return undefined
  const trimmed = sessionId.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

export function resetCommandCodeSessionHeaderState(state: CommandCodeSessionHeaderState): void {
  state.trackedPiSessionId = undefined
  state.bootstrapSessionId = undefined
}

export function noteCommandCodeTrackedPiSessionId(
  state: CommandCodeSessionHeaderState,
  sessionId: string | undefined,
): void {
  const id = presentCommandCodeSessionId(sessionId)
  if (!id) return
  state.trackedPiSessionId = id
  state.bootstrapSessionId = undefined
}

function ensurePreTrackingBootstrapSessionId(state: CommandCodeSessionHeaderState): string {
  if (!state.bootstrapSessionId) {
    state.bootstrapSessionId = (state.createBootstrapId ?? randomUUID)()
  }
  return state.bootstrapSessionId
}

export type SessionHeaderFallback = string | undefined | CommandCodeSessionHeaderState

export function resolveTrackedPiSessionId(
  state: CommandCodeSessionHeaderState,
): string | undefined {
  const live = presentCommandCodeSessionId(state.readPiSessionId?.())
  if (live) {
    if (live !== state.trackedPiSessionId) {
      state.trackedPiSessionId = live
      state.bootstrapSessionId = undefined
    }
    return live
  }
  return presentCommandCodeSessionId(state.trackedPiSessionId)
}

function trackedPiSessionFallback(fallback: SessionHeaderFallback): string | undefined {
  if (typeof fallback === "string" || fallback === undefined) {
    return presentCommandCodeSessionId(fallback)
  }
  return resolveTrackedPiSessionId(fallback)
}

function bootstrapState(
  fallback: SessionHeaderFallback,
): CommandCodeSessionHeaderState | undefined {
  return typeof fallback === "object" && fallback !== undefined ? fallback : undefined
}

export function pickCommandCodeSessionId(
  optionsSessionId: string | undefined,
  sessionIdFallback: SessionHeaderFallback,
  cacheRetention?: string,
): string | undefined {
  const opt = presentCommandCodeSessionId(optionsSessionId)
  const fb = trackedPiSessionFallback(sessionIdFallback)
  if (!opt && !fb) {
    const state = bootstrapState(sessionIdFallback)
    if (!state) return undefined
    return ensurePreTrackingBootstrapSessionId(state)
  }
  // Compaction/summary: keep the stable pi session id, not pi's per-request cache key.
  if (cacheRetention === "none" && fb) return fb
  // After /new, /resume, or compat calls: options.sessionId can be ahead of a stale fallback.
  if (opt && fb && opt !== fb) return opt
  return fb ?? opt
}

/** Mirror CommandCode-Session-Id into stream options for compat-registry callers. */
export function withCommandCodeSessionHeaders<O extends SessionHeaderStreamOptions | undefined>(
  options: O,
  sessionIdFallback?: SessionHeaderFallback,
): O {
  const sessionId = pickCommandCodeSessionId(
    options?.sessionId,
    sessionIdFallback,
    options?.cacheRetention,
  )
  if (!sessionId) return options
  const headers = { ...(options?.headers ?? {}) }
  applyCommandCodeSessionHeader(headers, sessionId)
  if (!options) return { headers } as O
  return { ...options, headers } as O
}
