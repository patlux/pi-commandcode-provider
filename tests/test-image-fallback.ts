import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { apiForModelId, type CommandCodeModel } from "../src/models.ts"
import {
  contextHasImages,
  createResponsesImageFallbackCache,
  eventRequestsResponsesImageFallback,
  forcedResponsesImageErrorMessage,
  imageFallbackAllowed,
  isResponsesWireImageRejection,
  resolveWireWithImageFallback,
  streamWithResponsesImageFallback,
} from "../src/image-fallback.ts"
import type { AssistantMessageEvent, ContextLike, ModelLike } from "../src/types.ts"
import { collectEvents, createTestEventStream, makeContext, makeModel } from "./helpers.ts"

const responsesModel: CommandCodeModel = {
  id: "deepseek/deepseek-v4.1-flash",
  name: "DeepSeek",
  api: "openai-responses",
  reasoning: true,
  contextWindow: 200000,
  maxTokens: 65536,
}

const completionsOnly: CommandCodeModel = {
  id: "gpt-5.4",
  name: "GPT",
  api: "openai-completions",
  reasoning: true,
  contextWindow: 200000,
  maxTokens: 65536,
}

describe("responses image fallback", () => {
  it("detects image blocks in host context", () => {
    assert.equal(contextHasImages(makeContext()), false)
    assert.equal(
      contextHasImages(
        makeContext({
          messages: [
            {
              role: "user",
              content: [{ type: "text", text: "hi" }, { type: "image_url", image_url: { url: "x" } }],
            },
          ],
        }),
      ),
      true,
    )
  })

  it("classifies Responses wire image rejections separately from overflow", () => {
    const detail =
      'commandcode API error (400): {"error":{"message":"bad input.content.type","type":"invalid_request_error","param":"input.content.type"}}'
    assert.equal(isResponsesWireImageRejection(detail, 400), true)
    assert.equal(
      isResponsesWireImageRejection("context_length_exceeded: prompt too large", 400),
      false,
    )
    assert.equal(isResponsesWireImageRejection(detail, 403), false)
  })

  it("bypasses Responses for cached image turns only under auto routing", () => {
    const cache = createResponsesImageFallbackCache(60_000, () => 1_000)
    assert.equal(
      resolveWireWithImageFallback({
        catalogModel: responsesModel,
        modelId: responsesModel.id,
        routing: {},
        hasImages: true,
        cache,
      }),
      "openai-responses",
    )
    cache.rememberSuccessfulFallback(responsesModel.id, 1_000)
    assert.equal(
      resolveWireWithImageFallback({
        catalogModel: responsesModel,
        modelId: responsesModel.id,
        routing: {},
        hasImages: true,
        cache,
      }),
      "openai-completions",
    )
    assert.equal(
      resolveWireWithImageFallback({
        catalogModel: responsesModel,
        modelId: responsesModel.id,
        routing: {},
        hasImages: false,
        cache,
      }),
      "openai-responses",
    )
    assert.equal(
      resolveWireWithImageFallback({
        catalogModel: responsesModel,
        modelId: responsesModel.id,
        routing: { [responsesModel.id]: "responses" },
        hasImages: true,
        cache,
      }),
      "openai-responses",
    )
    assert.equal(
      resolveWireWithImageFallback({
        catalogModel: completionsOnly,
        modelId: completionsOnly.id,
        routing: {},
        hasImages: true,
        cache,
      }),
      "openai-completions",
    )
    assert.equal(
      resolveWireWithImageFallback({
        catalogModel: undefined,
        modelId: "claude-sonnet-4-6",
        routing: {},
        hasImages: false,
        cache,
      }),
      apiForModelId("claude-sonnet-4-6"),
    )
  })

  it("retries on Chat Completions after an image 400 on Responses", async () => {
    const apis: string[] = []
    const stream = streamWithResponsesImageFallback(
      {
        createStream: createTestEventStream,
        streamNative: (model, _context, options) => {
          apis.push(model.api)
          const output = createTestEventStream()
          const run = async () => {
            await (options?.onResponse?.({ status: model.api === "openai-responses" ? 400 : 200, headers: {} }, model))
            if (model.api === "openai-responses") {
              output.push({
                type: "error",
                reason: "error",
                error: {
                  role: "assistant",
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
                  stopReason: "error",
                  errorMessage:
                    'API error 400: {"type":"invalid_request_error","param":"input.content.type"}',
                  timestamp: Date.now(),
                },
              })
            } else {
              output.push({
                type: "done",
                reason: "stop",
                message: {
                  role: "assistant",
                  content: [{ type: "text", text: "ok" }],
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
                  stopReason: "stop",
                  timestamp: Date.now(),
                },
              })
            }
            output.end()
          }
          void run()
          return output
        },
        resolveCatalogModel: () => responsesModel,
        routing: () => ({}),
        cache: createResponsesImageFallbackCache(),
        buildModelForWire: (model, _catalog, wire) => ({ ...model, api: wire }),
        buildOptionsForWire: (_wire, options) => options,
      },
      makeModel({ id: responsesModel.id }),
      makeContext({
        messages: [
          {
            role: "user",
            content: [{ type: "image_url", image_url: { url: "data:image/png;base64,AA==" } }],
          },
        ],
      }),
    )
    const events = await collectEvents(stream)
    assert.deepEqual(apis, ["openai-responses", "openai-completions"])
    assert.equal(events.at(-1)?.type, "done")
  })

  it("does not retry when Responses is explicitly forced", async () => {
    let calls = 0
    const stream = streamWithResponsesImageFallback(
      {
        createStream: createTestEventStream,
        streamNative: (model) => {
          calls += 1
          const output = createTestEventStream()
          output.push({
            type: "error",
            reason: "error",
            error: {
              role: "assistant",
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
              stopReason: "error",
              errorMessage: "invalid_request_error on input.content.type",
              timestamp: Date.now(),
            },
          })
          output.end()
          return output
        },
        resolveCatalogModel: () => responsesModel,
        routing: () => ({ [responsesModel.id]: "responses" }),
        cache: createResponsesImageFallbackCache(),
        buildModelForWire: (model, _catalog, wire) => ({ ...model, api: wire }),
        buildOptionsForWire: (_wire, options) => options,
      },
      makeModel({ id: responsesModel.id }),
      makeContext({
        messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "x" } }] }],
      }),
    )
    const events = await collectEvents(stream)
    assert.equal(calls, 1)
    const error = events.at(-1)
    assert.equal(error?.type, "error")
    if (error?.type === "error") {
      assert.match(error.error.errorMessage ?? "", /Use \/commandcode-endpoint/)
    }
  })

  it("documents the forced-endpoint message contract", () => {
    assert.match(
      forcedResponsesImageErrorMessage("deepseek/deepseek-v4.1-flash", "invalid_request_error"),
      /chat-completions/i,
    )
  })

  it("gates fallback eligibility on auto routing and catalog wire", () => {
    assert.equal(imageFallbackAllowed("auto", responsesModel, true), true)
    assert.equal(imageFallbackAllowed("responses", responsesModel, true), false)
    assert.equal(imageFallbackAllowed("auto", responsesModel, false), false)
    assert.equal(imageFallbackAllowed("auto", completionsOnly, true), false)
  })

  it("does not cache bypass when the fallback stream ends without done", async () => {
    const cache = createResponsesImageFallbackCache()
    const stream = streamWithResponsesImageFallback(
      {
        createStream: createTestEventStream,
        streamNative: (model) => {
          const output = createTestEventStream()
          const run = async () => {
            if (model.api === "openai-responses") {
              output.push({
                type: "error",
                reason: "error",
                error: {
                  role: "assistant",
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
                  stopReason: "error",
                  errorMessage: "invalid_request_error on input.content.type",
                  timestamp: Date.now(),
                },
              })
            }
            output.end()
          }
          void run()
          return output
        },
        resolveCatalogModel: () => responsesModel,
        routing: () => ({}),
        cache,
        buildModelForWire: (model, _catalog, wire) => ({ ...model, api: wire }),
        buildOptionsForWire: (_wire, options) => options,
      },
      makeModel({ id: responsesModel.id }),
      makeContext({
        messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "x" } }] }],
      }),
    )
    await collectEvents(stream)
    assert.equal(cache.shouldBypassResponses(responsesModel.id), false)
  })

  it("surfaces forced Responses guidance when the native stream throws", async () => {
    const stream = streamWithResponsesImageFallback(
      {
        createStream: createTestEventStream,
        streamNative: (model) => {
          const output = createTestEventStream()
          output[Symbol.asyncIterator] = async function* () {
            throw new Error("invalid_request_error param input.content.type")
            yield* []
          }
          return output
        },
        resolveCatalogModel: () => responsesModel,
        routing: () => ({ [responsesModel.id]: "responses" }),
        cache: createResponsesImageFallbackCache(),
        buildModelForWire: (model, _catalog, wire) => ({ ...model, api: wire }),
        buildOptionsForWire: (_wire, options) => options,
      },
      makeModel({ id: responsesModel.id }),
      makeContext({
        messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "x" } }] }],
      }),
    )
    const events = await collectEvents(stream)
    const error = events.at(-1)
    assert.equal(error?.type, "error")
    if (error?.type === "error") {
      assert.match(error.error.errorMessage ?? "", /Use \/commandcode-endpoint/)
    }
  })

  it("records aborted iterators with reason aborted", async () => {
    const controller = new AbortController()
    controller.abort()
    const stream = streamWithResponsesImageFallback(
      {
        createStream: createTestEventStream,
        streamNative: () => {
          const output = createTestEventStream()
          output[Symbol.asyncIterator] = async function* () {
            throw new DOMException("The operation was aborted", "AbortError")
            yield* []
          }
          return output
        },
        resolveCatalogModel: () => responsesModel,
        routing: () => ({}),
        cache: createResponsesImageFallbackCache(),
        buildModelForWire: (model, _catalog, wire) => ({ ...model, api: wire }),
        buildOptionsForWire: (_wire, options) => options,
      },
      makeModel({ id: responsesModel.id }),
      makeContext(),
      { signal: controller.signal },
    )
    const events = await collectEvents(stream)
    const error = events.at(-1)
    assert.equal(error?.type, "error")
    if (error?.type === "error") assert.equal(error.reason, "aborted")
  })

  it("classifies retryable stream error events", () => {
    const context: ContextLike = makeContext({
      messages: [{ role: "user", content: [{ type: "image", data: "x", mimeType: "image/png" }] }],
    })
    const event: AssistantMessageEvent = {
      type: "error",
      reason: "error",
      error: {
        role: "assistant",
        content: [],
        api: "openai-responses",
        provider: "commandcode",
        model: responsesModel.id,
        usage: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: "error",
        errorMessage: "invalid_request_error param input.content.type",
        timestamp: 0,
      },
    }
    assert.equal(
      eventRequestsResponsesImageFallback(event, "openai-responses", "auto", responsesModel, context, 400),
      true,
    )
    assert.equal(
      eventRequestsResponsesImageFallback(event, "openai-responses", "responses", responsesModel, context, 400),
      false,
    )
  })
})