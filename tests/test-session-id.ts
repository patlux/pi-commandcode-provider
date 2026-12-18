import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  COMMAND_CODE_SESSION_ID_HEADER,
  applyCommandCodeSessionHeader,
  pickCommandCodeSessionId,
  withCommandCodeSessionHeaders,
  type SessionHeaderStreamOptions,
} from "../src/session-id.ts"

function hasCommandCodeSessionIdHeader(
  headers: Record<string, string | null> | undefined,
): boolean {
  if (!headers) return false
  return Object.keys(headers).some((key) => key.toLowerCase() === "commandcode-session-id")
}

describe("applyCommandCodeSessionHeader", () => {
  it("sets CommandCode-Session-Id when absent", () => {
    const headers: Record<string, string | null> = {}
    applyCommandCodeSessionHeader(headers, "sess-abc")
    assert.equal(headers[COMMAND_CODE_SESSION_ID_HEADER], "sess-abc")
  })

  it("does not override an existing CommandCode-Session-Id", () => {
    const headers = { [COMMAND_CODE_SESSION_ID_HEADER]: "keep-me" }
    applyCommandCodeSessionHeader(headers, "sess-other")
    assert.equal(headers[COMMAND_CODE_SESSION_ID_HEADER], "keep-me")
  })

  it("treats a case-insensitive existing header as present", () => {
    const headers: Record<string, string | null> = { "commandcode-session-id": "keep-me" }
    applyCommandCodeSessionHeader(headers, "sess-other")
    assert.equal(headers["commandcode-session-id"], "keep-me")
    assert.equal(Object.hasOwn(headers, COMMAND_CODE_SESSION_ID_HEADER), false)
  })

  it("ignores empty session ids", () => {
    const headers: Record<string, string | null> = {}
    applyCommandCodeSessionHeader(headers, "")
    assert.equal(headers[COMMAND_CODE_SESSION_ID_HEADER], undefined)
  })
})

describe("pickCommandCodeSessionId", () => {
  it("uses the fallback on compaction turns with cacheRetention none", () => {
    assert.equal(pickCommandCodeSessionId("ephemeral", "stable", "none"), "stable")
  })

  it("uses options.sessionId when it disagrees with a stale fallback outside compaction", () => {
    assert.equal(pickCommandCodeSessionId("new-session", "old-session", "short"), "new-session")
  })
})

describe("withCommandCodeSessionHeaders", () => {
  it("prefers the stable pi session fallback over ephemeral options.sessionId", () => {
    const result = withCommandCodeSessionHeaders(
      { sessionId: "ephemeral-compaction-id", cacheRetention: "none" },
      "stable-pi-session",
    ) as SessionHeaderStreamOptions
    assert.equal(result.headers?.[COMMAND_CODE_SESSION_ID_HEADER], "stable-pi-session")
  })

  it("uses options.sessionId when no pi session fallback exists yet", () => {
    const result = withCommandCodeSessionHeaders(
      { sessionId: "from-options" },
      undefined,
    ) as SessionHeaderStreamOptions
    assert.equal(result.headers?.[COMMAND_CODE_SESSION_ID_HEADER], "from-options")
  })

  it("uses fallback when options omit sessionId", () => {
    const result = withCommandCodeSessionHeaders({}, "fallback") as SessionHeaderStreamOptions
    assert.equal(result.headers?.[COMMAND_CODE_SESSION_ID_HEADER], "fallback")
  })

  it("treats a blank options.sessionId as absent and uses the fallback", () => {
    const result = withCommandCodeSessionHeaders(
      { sessionId: "" },
      "fallback",
    ) as SessionHeaderStreamOptions
    assert.equal(result.headers?.[COMMAND_CODE_SESSION_ID_HEADER], "fallback")
  })

  it("omits the session header before session tracking is established when options.sessionId is blank", () => {
    for (const blankSessionId of ["", "   "] as const) {
      const result = withCommandCodeSessionHeaders(
        { sessionId: blankSessionId },
        undefined,
      ) as SessionHeaderStreamOptions
      assert.equal(hasCommandCodeSessionIdHeader(result.headers), false)
    }
  })

  it("returns undefined options unchanged without any session id", () => {
    assert.equal(withCommandCodeSessionHeaders(undefined), undefined)
  })
})
