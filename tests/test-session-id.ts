import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { COMMAND_CODE_SESSION_ID_HEADER, applyCommandCodeSessionHeader } from "../src/session-id.ts"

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
