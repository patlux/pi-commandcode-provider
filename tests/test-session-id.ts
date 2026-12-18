import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  COMMAND_CODE_SESSION_ID_HEADER,
  applyCommandCodeSessionHeader,
  noteCommandCodeTrackedPiSessionId,
  pickCommandCodeSessionId,
  resetCommandCodeSessionHeaderState,
  resolveTrackedPiSessionId,
  withCommandCodeSessionHeaders,
  type CommandCodeSessionHeaderState,
  type SessionHeaderStreamOptions,
} from "../src/session-id.ts"

function hasCommandCodeSessionIdHeader(
  headers: Record<string, string | null> | undefined,
): boolean {
  if (!headers) return false
  return Object.keys(headers).some((key) => key.toLowerCase() === "commandcode-session-id")
}

function sessionHeaderValue(
  headers: Record<string, string | null> | undefined,
): string | undefined {
  if (!headers) return undefined
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === "commandcode-session-id" && value) return value
  }
  return undefined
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

  it("reuses a bootstrap id across pre-tracking calls with blank options.sessionId", () => {
    const state: CommandCodeSessionHeaderState = { createBootstrapId: () => "bootstrap-a" }
    assert.equal(pickCommandCodeSessionId("", state), "bootstrap-a")
    assert.equal(pickCommandCodeSessionId("   ", state), "bootstrap-a")
    assert.equal(state.bootstrapSessionId, "bootstrap-a")
  })

  it("switches to the tracked pi session id and drops the bootstrap", () => {
    const state: CommandCodeSessionHeaderState = { createBootstrapId: () => "bootstrap-a" }
    assert.equal(pickCommandCodeSessionId("", state), "bootstrap-a")
    noteCommandCodeTrackedPiSessionId(state, "real-pi")
    assert.equal(pickCommandCodeSessionId("", state), "real-pi")
    assert.equal(state.bootstrapSessionId, undefined)
  })

  it("issues a fresh bootstrap id after session tracking resets", () => {
    const state: CommandCodeSessionHeaderState = {
      createBootstrapId: (() => {
        let count = 0
        return () => `bootstrap-${(count += 1)}`
      })(),
    }
    assert.equal(pickCommandCodeSessionId("", state), "bootstrap-1")
    noteCommandCodeTrackedPiSessionId(state, "real-pi")
    resetCommandCodeSessionHeaderState(state)
    assert.equal(pickCommandCodeSessionId("", state), "bootstrap-2")
  })

  it("prefers the live pi session id over a stale tracked fallback", () => {
    const state: CommandCodeSessionHeaderState = {
      trackedPiSessionId: "old-session",
      bootstrapSessionId: "bootstrap-wrong",
      readPiSessionId: () => "live-session",
    }
    assert.equal(resolveTrackedPiSessionId(state), "live-session")
    assert.equal(pickCommandCodeSessionId("", state), "live-session")
    assert.equal(state.bootstrapSessionId, undefined)
  })

  it("uses a fresh bootstrap after shutdown clears tracking and the live id is unavailable", () => {
    const state: CommandCodeSessionHeaderState = {
      trackedPiSessionId: "old-session",
      readPiSessionId: () => undefined,
      createBootstrapId: (() => {
        let count = 0
        return () => `bootstrap-${(count += 1)}`
      })(),
    }
    resetCommandCodeSessionHeaderState(state)
    state.readPiSessionId = () => undefined
    assert.equal(pickCommandCodeSessionId("", state), "bootstrap-1")
  })

  it("keeps the active pi session when a cancelled switch would have cleared tracking", () => {
    const state: CommandCodeSessionHeaderState = { createBootstrapId: () => "bootstrap-wrong" }
    noteCommandCodeTrackedPiSessionId(state, "active-pi-session")
    assert.equal(pickCommandCodeSessionId("", state), "active-pi-session")
    const merged = withCommandCodeSessionHeaders(
      { sessionId: "" },
      state,
    ) as SessionHeaderStreamOptions
    assert.equal(sessionHeaderValue(merged.headers), "active-pi-session")
  })

  it("keeps an explicit non-empty options.sessionId before tracking exists", () => {
    const state: CommandCodeSessionHeaderState = { createBootstrapId: () => "bootstrap-a" }
    assert.equal(pickCommandCodeSessionId("caller-id", state), "caller-id")
    assert.equal(state.bootstrapSessionId, undefined)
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

  it("sets and reuses a bootstrap session header when tracking is not established yet", () => {
    const state: CommandCodeSessionHeaderState = { createBootstrapId: () => "bootstrap-a" }
    const options = { sessionId: "" as const, extra: true }
    const first = withCommandCodeSessionHeaders(options, state) as SessionHeaderStreamOptions & {
      extra?: boolean
    }
    const second = withCommandCodeSessionHeaders(
      { sessionId: "   " },
      state,
    ) as SessionHeaderStreamOptions
    assert.equal(sessionHeaderValue(first.headers), "bootstrap-a")
    assert.equal(sessionHeaderValue(second.headers), "bootstrap-a")
    assert.equal(options.extra, true)
    assert.equal(Object.hasOwn(options, "headers"), false)
  })

  it("returns undefined options unchanged without any session id", () => {
    assert.equal(withCommandCodeSessionHeaders(undefined), undefined)
  })
})
