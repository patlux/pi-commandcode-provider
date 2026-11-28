import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { normalizeCommandCodeResponsesResponse } from "../src/responses-stream.ts"
import { createCommandCodeTransportRouter } from "../src/transport.ts"
import type {
  AssistantMessageEvent,
  AssistantMessageEventStreamLike,
  StreamOptions,
} from "../src/types.ts"
import { collectEvents, createTestEventStream, makeContext, makeModel } from "./helpers.ts"

const MODEL_NOT_IN_PLAN_BODY = JSON.stringify({
  error: {
    message: "MODEL_NOT_IN_PLAN: raw-private-provider-error",
    type: "permission_error",
    code: "FORBIDDEN",
  },
})

const PROVIDER_ACCESS_REQUIRED =
  "Command Code Provider API access is required (403 upgrade_required). The Go plan does not include API use. Use a plan with documented Provider API access and retry. If you changed accounts, sign in again. See https://commandcode.ai/docs/provider."

function completedStream(text: string): AssistantMessageEventStreamLike {
  const stream = createTestEventStream()
  const model = makeModel()
  const message = {
    role: "assistant" as const,
    content: [{ type: "text" as const, text }],
    api: model.api,
    provider: model.provider,
    model: model.id,
    usage: {
      input: 1,
      output: 1,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 2,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    },
    stopReason: "stop" as const,
    timestamp: Date.now(),
  }
  const events: AssistantMessageEvent[] = [
    { type: "start", partial: message },
    { type: "text_start", contentIndex: 0, partial: message },
    { type: "text_delta", contentIndex: 0, delta: text, partial: message },
    { type: "text_end", contentIndex: 0, content: text, partial: message },
    { type: "done", reason: "stop", message },
  ]
  for (const event of events) stream.push(event)
  stream.end()
  return stream
}

function providerStream(text: string, options?: StreamOptions): AssistantMessageEventStreamLike {
  const stream = createTestEventStream()
  const run = async () => {
    const received = await (options?.fetch ?? fetch)("https://provider.test", {})
    await options?.onResponse?.(
      { status: received.status, headers: {} },
      makeModel({ api: "openai-completions" }),
    )
    const source = completedStream(text)
    for await (const event of source) stream.push(event)
    stream.end()
  }
  run().catch(() => stream.end())
  return stream
}

// A decoy makes an accidental reintroduction of the old fallback observable.
// Passing a variable retains structural compatibility without exposing an opt-in API.
function providerOnlyRouter(deps: Parameters<typeof createCommandCodeTransportRouter>[0]) {
  const dependencies = { ...deps, streamGenerate: () => completedStream("unexpected-generate") }
  return createCommandCodeTransportRouter(dependencies)
}

describe("Command Code Provider API entitlement", () => {
  it("uses the provider and preserves successful events", async () => {
    let calls = 0
    const router = providerOnlyRouter({
      createStream: createTestEventStream,
      streamProvider: () => {
        calls += 1
        return completedStream("provider")
      },
    })
    assert.equal(router.getTransport(), "unknown")
    for (let index = 0; index < 2; index++) {
      const events = await collectEvents(router.stream(makeModel(), makeContext()))
      assert.equal(events.at(-1)?.type, "done")
    }
    assert.equal(calls, 2)
    assert.equal(router.getTransport(), "provider")
    router.reset()
    assert.equal(router.getTransport(), "unknown")
  })

  for (const rejects of [false, true]) {
    it(`rejects upgrade_required without fallback (iterator rejects=${rejects})`, async () => {
      let requests = 0
      const statuses: number[] = []
      const router = providerOnlyRouter({
        createStream: createTestEventStream,
        streamProvider: (_model, _context, options) => {
          const stream = createTestEventStream()
          stream[Symbol.asyncIterator] = async function* () {
            const response = await (options?.fetch ?? fetch)("https://provider.test", {})
            await options?.onResponse?.({ status: response.status, headers: {} }, makeModel())
            yield* completedStream("blocked-provider-output")
            if (rejects) throw new Error("raw-private-provider-error")
          }
          return stream
        },
      })
      for (const apiKey of ["go-key", "go-key", "new-key"]) {
        const events = await collectEvents(
          router.stream(makeModel(), makeContext(), {
            apiKey,
            fetch: async () => {
              requests += 1
              return new Response(
                JSON.stringify({
                  error: { code: "upgrade_required", message: "raw-private-provider-error" },
                }),
                { status: 403 },
              )
            },
            onResponse: async (response) => {
              statuses.push(response.status)
            },
          }),
        )
        assert.deepEqual(
          events.map((event) => event.type),
          ["error"],
        )
        const terminal = events.at(-1)
        assert.ok(terminal?.type === "error")
        assert.equal(terminal.error.errorMessage, PROVIDER_ACCESS_REQUIRED)
        assert.doesNotMatch(
          JSON.stringify(events),
          /raw-private-provider-error|blocked-provider-output/,
        )
      }
      assert.equal(
        requests,
        3,
        "exactly one provider request per stream; no fallback or cached bypass",
      )
      assert.deepEqual(statuses, [403, 403, 403], "diagnostics still see denied responses")
      assert.equal(router.getTransport(), "unknown", "a denial is not a successful transport probe")
    })
  }

  for (const rejects of [false, true]) {
    it(`explains a model-specific denial and does not cache it (iterator rejects=${rejects})`, async () => {
      const statuses: number[] = []
      let requests = 0
      const router = providerOnlyRouter({
        createStream: createTestEventStream,
        streamProvider: (model, _context, options) => {
          const stream = createTestEventStream()
          stream[Symbol.asyncIterator] = async function* () {
            const response = await (options?.fetch ?? fetch)("https://provider.test", {})
            await options?.onResponse?.({ status: response.status, headers: {} }, model)
            if (!response.ok) {
              assert.equal(await response.text(), MODEL_NOT_IN_PLAN_BODY)
              if (rejects) throw new Error("raw-private-provider-error")
              const done = (await collectEvents(completedStream("mock"))).at(-1)
              assert.ok(done?.type === "done")
              yield {
                type: "error",
                reason: "error",
                error: {
                  ...done.message,
                  stopReason: "error",
                  errorMessage: "raw-private-provider-error",
                },
              }
            } else {
              yield* completedStream("provider accepted")
            }
          }
          return stream
        },
      })
      const model = makeModel()
      const options: StreamOptions = {
        apiKey: "same-key",
        onResponse: async ({ status }) => {
          statuses.push(status)
        },
        fetch: async () =>
          ++requests === 1
            ? new Response(MODEL_NOT_IN_PLAN_BODY, { status: 403 })
            : new Response("ok"),
      }
      const denied = await collectEvents(router.stream(model, makeContext(), options))
      assert.equal(denied.length, 1)
      const event = denied[0]
      assert.ok(event?.type === "error")
      assert.equal(event.error.model, model.id)
      assert.match(event.error.errorMessage ?? "", /current plan \(403 MODEL_NOT_IN_PLAN\)/)
      assert.doesNotMatch(event.error.errorMessage ?? "", /raw-private-provider-error|Go plan/)
      assert.equal(router.getTransport(), "unknown")
      const accepted = await collectEvents(router.stream(model, makeContext(), options))
      assert.equal(accepted.at(-1)?.type, "done")
      assert.deepEqual(statuses, [403, 200])
      assert.equal(requests, 2)
    })
  }

  it("does not rewrite unrelated errors or malformed entitlement responses", async () => {
    for (const [status, body] of [
      [401, MODEL_NOT_IN_PLAN_BODY],
      [
        403,
        '{"error":{"message":"Authentication failed. Please check your credentials.","type":"permission_error","code":"FORBIDDEN"}}',
      ],
      [
        403,
        '{"error":{"message":"Unexpected text MODEL_NOT_IN_PLAN: not a prefix","type":"permission_error","code":"FORBIDDEN"}}',
      ],
      [401, '{"error":{"code":"upgrade_required"}}'],
      [403, '{"error":{"code":"permission_denied"}}'],
      [403, "invalid JSON"],
      [429, "limited"],
    ]) {
      const router = providerOnlyRouter({
        createStream: createTestEventStream,
        streamProvider: (_model, _context, options) => {
          const stream = createTestEventStream()
          stream[Symbol.asyncIterator] = async function* () {
            await (options?.fetch ?? fetch)("https://provider.test", {})
            throw new Error("original host error")
          }
          return stream
        },
      })
      assert.ok(typeof status === "number" && typeof body === "string")
      const events = await collectEvents(
        router.stream(makeModel(), makeContext(), {
          fetch: async () => new Response(body, { status }),
        }),
      )
      const terminal = events.at(-1)
      assert.ok(terminal?.type === "error")
      assert.equal(terminal.error.errorMessage, "original host error")
    }
  })

  it("does not cache an entitlement denial after the key changes", async () => {
    const router = providerOnlyRouter({
      createStream: createTestEventStream,
      streamProvider: (_model, _context, options) => providerStream("provider", options),
    })
    const denied = await collectEvents(
      router.stream(makeModel(), makeContext(), {
        apiKey: "go-key",
        fetch: async () => new Response('{"code":"upgrade_required"}', { status: 403 }),
      }),
    )
    assert.equal(denied.at(-1)?.type, "error")
    const accepted = await collectEvents(
      router.stream(makeModel(), makeContext(), {
        apiKey: "provider-key",
        fetch: async () => new Response("ok"),
      }),
    )
    assert.equal(accepted.at(-1)?.type, "done")
  })

  it("preserves abort classification without a second request", async () => {
    const controller = new AbortController()
    controller.abort()
    const router = providerOnlyRouter({
      createStream: createTestEventStream,
      streamProvider: () => {
        throw new Error("aborted")
      },
    })
    const events = await collectEvents(
      router.stream(makeModel(), makeContext(), { signal: controller.signal }),
    )
    const terminal = events.at(-1)
    assert.ok(terminal?.type === "error")
    assert.equal(terminal.reason, "aborted")
  })
})

describe("Provider entitlement diagnostics and error boundaries", () => {
  it(
    "keeps a single done terminal when the host iterator rejects after completion",
    { timeout: 2_000 },
    async () => {
      let lateRejectionReached = false
      const router = providerOnlyRouter({
        createStream: createTestEventStream,
        streamProvider: () => {
          const stream = createTestEventStream()
          stream[Symbol.asyncIterator] = async function* () {
            yield* completedStream("provider")
            lateRejectionReached = true
            throw new Error("late host rejection")
          }
          return stream
        },
      })
      const events: AssistantMessageEvent[] = []
      // Unlike collectEvents, drain through end so a second terminal stays observable.
      for await (const event of router.stream(makeModel(), makeContext())) events.push(event)
      assert.equal(lateRejectionReached, true, "consume the host iterator through its rejection")
      assert.deepEqual(
        events.map((event) => event.type),
        ["start", "text_start", "text_delta", "text_end", "done"],
      )
      assert.equal(events.filter((event) => event.type === "done").length, 1)
      assert.equal(
        events.some((event) => event.type === "error"),
        false,
      )
      assert.equal(router.getTransport(), "provider")
    },
  )

  it("redacts rejected host errors", async () => {
    const router = providerOnlyRouter({
      createStream: createTestEventStream,
      streamProvider: () => {
        throw new Error("api_key=private_test_secret")
      },
    })
    const events = await collectEvents(router.stream(makeModel(), makeContext()))
    const terminal = events.at(-1)
    assert.ok(terminal?.type === "error")
    assert.match(terminal.error.errorMessage ?? "", /api_key=\[redacted\]/)
    assert.doesNotMatch(JSON.stringify(events), /private_test_secret/)
    assert.equal(router.getTransport(), "unknown")
  })

  it("redacts emitted host errors and retains abort classification", async () => {
    const model = makeModel()
    const error = {
      role: "assistant" as const,
      content: [],
      api: model.api,
      provider: model.provider,
      model: model.id,
      usage: {
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        totalTokens: 0,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
      },
      stopReason: "aborted" as const,
      errorMessage: "Bearer private_test_secret",
      timestamp: 1,
    }
    const router = providerOnlyRouter({
      createStream: createTestEventStream,
      streamProvider: () => {
        const stream = createTestEventStream()
        stream.push({ type: "error", reason: "aborted", error })
        stream.end()
        return stream
      },
    })
    const events = await collectEvents(router.stream(model, makeContext()))
    const terminal = events.at(-1)
    assert.ok(terminal?.type === "error")
    assert.equal(terminal.reason, "aborted")
    assert.equal(terminal.error.stopReason, "aborted")
    assert.equal(terminal.error.errorMessage, "Bearer [redacted]")
    assert.equal(error.errorMessage, "Bearer private_test_secret", "do not mutate host events")
    assert.equal(router.getTransport(), "unknown")
  })

  it("forgets previous success when a new attempt is denied, even with the same key", async () => {
    let denied = false
    const router = providerOnlyRouter({
      createStream: createTestEventStream,
      streamProvider: (_model, _context, options) => providerStream("provider", options),
    })
    const options = {
      apiKey: "same-key",
      fetch: async () =>
        denied
          ? new Response('{"error":{"code":"upgrade_required"}}', { status: 403 })
          : new Response("ok"),
    }
    await collectEvents(router.stream(makeModel(), makeContext(), options))
    assert.equal(router.getTransport(), "provider")
    denied = true
    assert.equal(
      (await collectEvents(router.stream(makeModel(), makeContext(), options))).at(-1)?.type,
      "error",
    )
    assert.equal(router.getTransport(), "unknown")
    denied = false
    assert.equal(
      (await collectEvents(router.stream(makeModel(), makeContext(), options))).at(-1)?.type,
      "done",
    )
    assert.equal(router.getTransport(), "provider", "no sticky denial or fallback")
  })

  for (const reset of [false, true]) {
    it(`does not let an older request overwrite a newer denied attempt (reset=${reset})`, async () => {
      let release!: () => void
      const gate = new Promise<void>((resolve) => {
        release = resolve
      })
      const router = providerOnlyRouter({
        createStream: createTestEventStream,
        streamProvider: (_model, _context, options) => providerStream("provider", options),
      })
      const older = collectEvents(
        router.stream(makeModel(), makeContext(), {
          apiKey: "old-key",
          fetch: async () => {
            await gate
            return new Response("ok")
          },
        }),
      )
      if (reset) router.reset()
      const newer = await collectEvents(
        router.stream(makeModel(), makeContext(), {
          apiKey: reset ? "old-key" : "new-key",
          fetch: async () => new Response('{"code":"upgrade_required"}', { status: 403 }),
        }),
      )
      assert.equal(newer.at(-1)?.type, "error")
      assert.equal(router.getTransport(), "unknown")
      release()
      await older
      assert.equal(
        router.getTransport(),
        "unknown",
        "stale success must not replace the current denial",
      )
    })
  }
})

const encoder = new TextEncoder()

function sseHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return { "content-type": "text/event-stream; charset=utf-8", ...extra }
}

async function readAll(response: Response): Promise<string> {
  const reader = response.body!.getReader()
  const decoder = new TextDecoder("utf-8", { ignoreBOM: true })
  let output = ""
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    output += decoder.decode(value, { stream: true })
  }
  output += decoder.decode()
  return output
}

async function readWithTimeout(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  timeoutMs = 2_000,
): Promise<ReadableStreamReadResult<Uint8Array>> {
  return await Promise.race([
    reader.read(),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`read timed out after ${timeoutMs}ms`)), timeoutMs),
    ),
  ])
}

function findBytes(haystack: Uint8Array, needle: readonly number[]): number {
  outer: for (let i = 0; i + needle.length <= haystack.length; i += 1) {
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) continue outer
    }
    return i
  }
  return -1
}

describe("Command Code Responses stream normalizer", () => {
  it("emits the canonical event incrementally across split chunks", async () => {
    const event = {
      type: "response.reasoning.delta",
      output_index: 0,
      content_index: 0,
      item_id: "rs_1",
      delta: "наб",
    }
    const frame = `event: response.reasoning.delta\ndata: ${JSON.stringify(event)}\n\n`
    const bytes = encoder.encode(frame)
    const typeSplit = findBytes(bytes, [0x72, 0x65, 0x61, 0x73, 0x6f, 0x6e]) + 4
    // Land inside the first Cyrillic character so the decoder must buffer bytes.
    const charSplit = findBytes(bytes, [0xd0, 0xbd]) + 1

    let sourceController!: ReadableStreamDefaultController<Uint8Array>
    const source = new ReadableStream<Uint8Array>({
      start(controller) {
        sourceController = controller
      },
    })
    const response = new Response(source, { status: 200, headers: sseHeaders() })
    const normalized = normalizeCommandCodeResponsesResponse(response)
    assert.notEqual(normalized, response)
    const reader = normalized.body!.getReader()

    sourceController.enqueue(bytes.slice(0, typeSplit))
    sourceController.enqueue(bytes.slice(typeSplit, charSplit))
    sourceController.enqueue(bytes.slice(charSplit))

    const first = await readWithTimeout(reader)
    assert.equal(first.done, false)
    const text = new TextDecoder().decode(first.value)
    assert.match(text, /^event: response\.reasoning_text\.delta\n/)
    const dataLine = text.split("\n").find((line) => line.startsWith("data: "))
    assert.ok(dataLine, `missing data line in ${JSON.stringify(text)}`)
    const parsed = JSON.parse(dataLine.slice("data: ".length))
    assert.equal(parsed.type, "response.reasoning_text.delta")
    assert.equal(parsed.delta, "наб")
    assert.equal(parsed.item_id, "rs_1")
    assert.equal(parsed.output_index, 0)
    assert.equal(parsed.content_index, 0)

    // The upstream response is still open, yet the delta was already emitted.
    sourceController.close()
    const end = await readWithTimeout(reader)
    assert.equal(end.done, true)
  })

  it("preserves a leading BOM when rewriting event or data lines", async () => {
    const alias = { type: "response.reasoning.delta", output_index: 0, delta: "hi" }
    const canonical = { ...alias, type: "response.reasoning_text.delta" }
    for (const includeEvent of [false, true]) {
      const input =
        "\uFEFF" +
        (includeEvent ? "event: response.reasoning.delta\n" : "") +
        `data: ${JSON.stringify(alias)}\n\n`
      const expected =
        "\uFEFF" +
        (includeEvent ? "event: response.reasoning_text.delta\n" : "") +
        `data: ${JSON.stringify(canonical)}\n\n`
      const response = new Response(input, { headers: sseHeaders() })
      assert.equal(await readAll(normalizeCommandCodeResponsesResponse(response)), expected)
    }
  })

  it("recognizes LF, CRLF, and CR boundaries and merges split data", async () => {
    const split = (json: string): [string, string] => [json.slice(0, 1), json.slice(1)]
    for (const ending of ["\n", "\r\n", "\r"]) {
      const alias = { type: "response.reasoning.delta", output_index: 0, delta: "hi" }
      const canonical = {
        type: "response.reasoning_text.delta",
        output_index: 1,
        delta: "yo",
        item_id: "rs_2",
      }
      const [head, tail] = split(JSON.stringify(alias))
      const frame =
        `event: response.reasoning.delta${ending}` +
        `data: ${head}${ending}` +
        `data: ${tail}${ending}${ending}` +
        `data: ${JSON.stringify(canonical)}${ending}${ending}`

      // Split the first CRLF pair across two chunks so the scanner must wait.
      const firstCrlf = frame.indexOf("\r\n")
      const chunks =
        ending === "\r\n" && firstCrlf !== -1
          ? [frame.slice(0, firstCrlf + 1), frame.slice(firstCrlf + 1)]
          : [frame]

      const source = new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
          controller.close()
        },
      })
      const response = new Response(source, { status: 200, headers: sseHeaders() })
      const output = await readAll(normalizeCommandCodeResponsesResponse(response))

      assert.equal(output.split("response.reasoning.delta").length - 1, 0, output)
      assert.equal(output.split("response.reasoning_text.delta").length - 1, 3, output)
      assert.ok(output.includes('"delta":"hi"'), output)
      assert.ok(output.includes(JSON.stringify(canonical)), output)
    }
  })

  it("normalizes trailing reasoning frames without adding a separator", async () => {
    const alias = { type: "response.reasoning.delta", output_index: 0, delta: "hi" }
    const canonical = { ...alias, type: "response.reasoning_text.delta" }
    for (const ending of ["", "\n", "\r\n", "\r"]) {
      const input = `event: response.reasoning.delta\ndata: ${JSON.stringify(alias)}${ending}`
      const expected = `event: response.reasoning_text.delta\ndata: ${JSON.stringify(canonical)}${ending}`
      assert.equal(
        await readAll(
          normalizeCommandCodeResponsesResponse(new Response(input, { headers: sseHeaders() })),
        ),
        expected,
      )
    }
    const truncated = 'data: {"type":"response.reasoning.delta"'
    assert.equal(
      await readAll(
        normalizeCommandCodeResponsesResponse(new Response(truncated, { headers: sseHeaders() })),
      ),
      truncated,
    )
  })

  it("warns once per response about unsupported reasoning shapes without exposing data", async () => {
    const warnings: string[] = []
    const invalid = [
      { type: "response.reasoning.delta", output_index: "0", delta: "private reasoning" },
      { type: "response.reasoning.delta", output_index: -1, delta: "private reasoning" },
      { type: "response.reasoning.delta", output_index: 0, delta: { secret: "private reasoning" } },
      { type: "response.reasoning.delta", output_index: 0 },
    ]
    const input = invalid.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("")
    const response = new Response(input, { headers: sseHeaders() })
    assert.equal(
      await readAll(
        normalizeCommandCodeResponsesResponse(response, (warning) => warnings.push(warning)),
      ),
      input,
    )
    assert.equal(warnings.length, 1)
    assert.match(warnings[0], /incremental reasoning/)
    assert.doesNotMatch(warnings[0], /private reasoning/)

    const trailing = `data: ${JSON.stringify(invalid[0])}`
    assert.equal(
      await readAll(
        normalizeCommandCodeResponsesResponse(
          new Response(trailing, { headers: sseHeaders() }),
          () => {
            throw new Error("diagnostic failure")
          },
        ),
      ),
      trailing,
    )
  })

  it("does not warn for canonical reasoning or unrelated malformed frames", async () => {
    const input =
      'data: {"type":"response.reasoning_text.delta","output_index":0,"delta":"hi"}\n\ndata: {not json\n\n'
    const warnings: string[] = []
    assert.equal(
      await readAll(
        normalizeCommandCodeResponsesResponse(
          new Response(input, { headers: sseHeaders() }),
          (warning) => warnings.push(warning),
        ),
      ),
      input,
    )
    assert.deepEqual(warnings, [])
  })

  it("leaves standard and malformed frames untouched", async () => {
    const aliasInDelta = {
      type: "response.output_text.delta",
      output_index: 0,
      delta: "response.reasoning.delta",
    }
    const input =
      `data: ${JSON.stringify({ type: "response.output_text.delta", output_index: 0, delta: "x" })}\n\n` +
      `data: ${JSON.stringify({ type: "response.reasoning.done", output_index: 0, text: "t" })}\n\n` +
      `data: ${JSON.stringify({ type: "response.output_item.done", output_index: 0, item: { type: "reasoning", id: "rs", content: [] } })}\n\n` +
      `data: ${JSON.stringify(aliasInDelta)}\n\n` +
      `: keep this comment\n\n` +
      `data: [DONE]\n\n` +
      `data: {not json\n\n` +
      `data: ${JSON.stringify({ type: "response.reasoning.delta", output_index: 0 })}\n\n` +
      `data: ${JSON.stringify({ type: "response.reasoning.delta", output_index: -1, delta: "x" })}\n\n`

    const source = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(input))
        controller.close()
      },
    })
    const response = new Response(source, { status: 200, headers: sseHeaders() })
    const output = await readAll(normalizeCommandCodeResponsesResponse(response))
    assert.equal(output, input)
  })

  it("returns non-SSE responses unchanged without reading the body", async () => {
    const errorResponse = new Response("nope", { status: 500 })
    assert.equal(normalizeCommandCodeResponsesResponse(errorResponse), errorResponse)

    const noBody = new Response(null, { status: 200 })
    assert.equal(noBody.body, null)
    assert.equal(normalizeCommandCodeResponsesResponse(noBody), noBody)

    let pulled = 0
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1
        controller.enqueue(encoder.encode("{}"))
        controller.close()
      },
    })
    const jsonResponse = new Response(body, {
      status: 200,
      headers: { "content-type": "application/json" },
    })
    assert.equal(normalizeCommandCodeResponsesResponse(jsonResponse), jsonResponse)
    assert.equal(pulled, 0)
  })

  it("preserves status and request metadata while dropping body-encoding headers", async () => {
    const source = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("data: [DONE]\n\n"))
        controller.close()
      },
    })
    const response = new Response(source, {
      status: 200,
      headers: sseHeaders({
        "request-id": "req_123",
        "content-length": "999",
        "content-encoding": "gzip",
      }),
    })
    const normalized = normalizeCommandCodeResponsesResponse(response)
    assert.equal(normalized.status, 200)
    assert.equal(normalized.statusText, response.statusText)
    assert.equal(normalized.headers.get("request-id"), "req_123")
    assert.equal(normalized.headers.get("content-length"), null)
    assert.equal(normalized.headers.get("content-encoding"), null)
  })

  it("propagates cancellation to the source stream", async () => {
    let resolveCancel!: (reason: unknown) => void
    const cancelled = new Promise<unknown>((resolve) => {
      resolveCancel = resolve
    })
    const source = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("data: {}\n\n"))
      },
      cancel(reason) {
        resolveCancel(reason)
      },
    })
    const response = new Response(source, { status: 200, headers: sseHeaders() })
    const reader = normalizeCommandCodeResponsesResponse(response).body!.getReader()
    await readWithTimeout(reader)
    await reader.cancel("stop")

    const reason = await Promise.race([
      cancelled,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("source was not cancelled")), 2_000),
      ),
    ])
    assert.equal(reason, "stop")
  })

  it("surfaces an input stream error instead of a clean end", async () => {
    const failure = new Error("boom")
    let first = true
    const source = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (first) {
          first = false
          controller.enqueue(encoder.encode("data: {}\n\n"))
          return
        }
        controller.error(failure)
      },
    })
    const response = new Response(source, { status: 200, headers: sseHeaders() })
    const reader = normalizeCommandCodeResponsesResponse(response).body!.getReader()
    const chunk = await readWithTimeout(reader)
    assert.equal(chunk.done, false)
    await assert.rejects(readWithTimeout(reader), /boom/)
  })
})

describe("normalizeCommandCodeResponsesResponse plaintext reasoning items", () => {
  const GLM_TEXT = "Count the r's: s-t-r-a-w-b-e-r-r-y. Three r's."
  const PLAINTEXT = { plaintextReasoningContent: true }

  function reasoningItem(extra: Record<string, unknown> = {}) {
    return { id: "rs_glm", type: "reasoning", summary: [], ...extra }
  }

  function frames(ending = "\n") {
    const added = {
      type: "response.output_item.added",
      output_index: 0,
      item: reasoningItem(),
    }
    const done = {
      type: "response.output_item.done",
      output_index: 0,
      item: reasoningItem({ encrypted_content: GLM_TEXT }),
    }
    return {
      added: `event: response.output_item.added${ending}data: ${JSON.stringify(added)}${ending}${ending}`,
      done: `event: response.output_item.done${ending}data: ${JSON.stringify(done)}${ending}${ending}`,
      delta:
        `event: response.reasoning_text.delta${ending}` +
        `data: ${JSON.stringify({
          type: "response.reasoning_text.delta",
          output_index: 0,
          content_index: 0,
          delta: GLM_TEXT,
          item_id: "rs_glm",
        })}${ending}${ending}`,
    }
  }

  async function normalize(input: string, options?: { plaintextReasoningContent?: boolean }) {
    return readAll(
      normalizeCommandCodeResponsesResponse(
        new Response(input, { headers: sseHeaders() }),
        undefined,
        options,
      ),
    )
  }

  it("emits the item text as a reasoning-text delta just before it completes", async () => {
    const stream = frames()
    const output = await normalize(stream.added + stream.done, PLAINTEXT)
    assert.equal(output, stream.added + stream.delta + stream.done)
  })

  it("keeps the same stream byte-identical without the model trait", async () => {
    const stream = frames()
    assert.equal(await normalize(stream.added + stream.done), stream.added + stream.done)
    assert.equal(
      await normalize(stream.added + stream.done, { plaintextReasoningContent: false }),
      stream.added + stream.done,
    )
  })

  it("does not repeat text that already arrived as a reasoning delta", async () => {
    const stream = frames()
    const earlier =
      'event: response.reasoning_text.delta\ndata: {"type":"response.reasoning_text.delta","output_index":0,"delta":"already"}\n\n'
    const output = await normalize(earlier + stream.added + stream.done, PLAINTEXT)
    assert.equal(output, earlier + stream.added + stream.done)
    assert.equal(output.split("event: response.reasoning_text.delta").length - 1, 1)
  })

  it("does not inject when the item carries a canonical summary", async () => {
    const done = {
      type: "response.output_item.done",
      output_index: 0,
      item: reasoningItem({
        encrypted_content: GLM_TEXT,
        summary: [{ type: "summary_text", text: "host renders this" }],
      }),
    }
    const input =
      'event: response.output_item.added\ndata: {"type":"response.output_item.added","output_index":0,"item":{"id":"rs_glm","type":"reasoning","summary":[]}}\n\n' +
      `event: response.output_item.done\ndata: ${JSON.stringify(done)}\n\n`
    assert.equal(await normalize(input, PLAINTEXT), input)
  })

  it("matches the stream line endings when injecting", async () => {
    const stream = frames("\r\n")
    const output = await normalize(stream.added + stream.done, PLAINTEXT)
    assert.equal(output, stream.added + stream.delta + stream.done)
  })
})
