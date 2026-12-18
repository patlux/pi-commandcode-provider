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
