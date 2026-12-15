import { apiForModelId, type CommandCodeApi, type CommandCodeModel } from "./models.ts"
import { normalizeCommandCodeErrorMessage } from "./overflow.ts"
import type {
  AssistantMessageEvent,
  AssistantMessageEventStreamLike,
  ContextLike,
  ModelLike,
  StreamOptions,
} from "./types.ts"
import { endpointChoiceForModel, resolveEndpoint, type EndpointChoice, type EndpointOverrides } from "./routing.ts"

/** After a successful Responses→Chat Completions fallback for images, skip Responses for image turns. */
export const RESPONSES_IMAGE_FALLBACK_TTL_MS = 10 * 60_000

const OUTPUT_LIMIT_REJECTION =
  /\b(?:max[_\s-]*(?:output[_\s-]*)?tokens?|output[_\s-]*token[_\s-]*limit)\b/i

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isImageContentBlock(value: unknown): boolean {
  if (!isRecord(value)) return false
  const type = value.type
  return type === "image" || type === "image_url"
}

/** True when the host context will emit at least one image block on the wire. */
export function contextHasImages(context: ContextLike): boolean {
  for (const message of context.messages ?? []) {
    if (messageHasImages(message)) return true
  }
  return false
}

function messageHasImages(message: { content?: unknown }): boolean {
  const { content } = message
  if (content === undefined) return false
  if (Array.isArray(content)) return content.some((block) => isImageContentBlock(block))
  return isImageContentBlock(content)
}

export function modelSupportsResponsesToCompletionsFallback(
  catalogModel: CommandCodeModel | undefined,
): boolean {
  if (!catalogModel) return false
  if (catalogModel.api === "anthropic-messages") return false
  // Catalog routes to Responses only when `/responses` is advertised; Chat Completions
  // remains available for every other non-Claude model on the Provider API.
  return catalogModel.api === "openai-responses"
}

/**
 * HTTP 400 `invalid_request_error` on the Responses wire for image-bearing requests,
 * excluding overflow and output-limit failures that must not trigger wire migration.
 */
export function isResponsesWireImageRejection(
  errorMessage: string | undefined,
  status?: number,
): boolean {
  if (!errorMessage) return false
  if (status !== undefined && status !== 400) return false
  if (!/invalid_request/i.test(errorMessage)) return false
  if (normalizeCommandCodeErrorMessage(errorMessage) !== undefined) return false
  if (OUTPUT_LIMIT_REJECTION.test(errorMessage)) return false
  if (/\brate[_\s-]*limit\b/i.test(errorMessage)) return false
  return true
}

export function forcedResponsesImageErrorMessage(modelId: string, detail: string): string {
  return (
    `Command Code rejected image input on the Responses wire (${detail}). ` +
    `This model accepts images on Chat Completions. ` +
    `Use /commandcode-endpoint ${modelId} chat-completions, or auto to let the provider choose.`
  )
}

export interface ResponsesImageFallbackCache {
  shouldBypassResponses(modelId: string, now?: number): boolean
  rememberSuccessfulFallback(modelId: string, now?: number): void
  clear(): void
}

export function createResponsesImageFallbackCache(
  ttlMs: number = RESPONSES_IMAGE_FALLBACK_TTL_MS,
  now: () => number = Date.now,
): ResponsesImageFallbackCache {
  const rememberedAt = new Map<string, number>()
  return {
    shouldBypassResponses(modelId: string, at = now()) {
      const seen = rememberedAt.get(modelId)
      if (seen === undefined) return false
      if (at - seen >= ttlMs) {
        rememberedAt.delete(modelId)
        return false
      }
      return true
    },
    rememberSuccessfulFallback(modelId: string, at = now()) {
      rememberedAt.set(modelId, at)
    },
    clear() {
      rememberedAt.clear()
    },
  }
}

export interface ResolveWireWithImageFallbackInput {
  catalogModel: CommandCodeModel | undefined
  modelId: string
  routing: EndpointOverrides
  hasImages: boolean
  cache: ResponsesImageFallbackCache
}

function catalogBaseWire(
  catalogModel: CommandCodeModel | undefined,
  modelId: string,
  routing: EndpointOverrides,
): CommandCodeApi {
  return catalogModel ? resolveEndpoint(catalogModel, routing) : apiForModelId(modelId)
}

/** Pick the Provider API wire for this turn, including the image bypass cache. */
export function resolveWireWithImageFallback(input: ResolveWireWithImageFallbackInput): CommandCodeApi {
  const base = catalogBaseWire(input.catalogModel, input.modelId, input.routing)
  if (base !== "openai-responses") return base
  const choice = endpointChoiceForModel(input.modelId, input.routing)
  if (choice !== "auto") return base
  if (!input.hasImages) return base
  if (!modelSupportsResponsesToCompletionsFallback(input.catalogModel)) return base
  if (input.cache.shouldBypassResponses(input.modelId)) return "openai-completions"
  return base
}

export function imageFallbackAllowed(
  choice: EndpointChoice,
  catalogModel: CommandCodeModel | undefined,
  hasImages: boolean,
): boolean {
  return (
    choice === "auto" &&
    hasImages &&
    modelSupportsResponsesToCompletionsFallback(catalogModel)
  )
}

type NativeStream = (
  model: ModelLike,
  context: ContextLike,
  options?: StreamOptions,
) => AssistantMessageEventStreamLike

export interface StreamWithResponsesImageFallbackDeps {
  createStream: () => AssistantMessageEventStreamLike
  streamNative: NativeStream
  resolveCatalogModel: (modelId: string) => CommandCodeModel | undefined
  routing: () => EndpointOverrides
  cache: ResponsesImageFallbackCache
  buildModelForWire: (
    model: ModelLike,
    catalogModel: CommandCodeModel | undefined,
    wire: CommandCodeApi,
  ) => ModelLike
  buildOptionsForWire: (
    wire: CommandCodeApi,
    options: StreamOptions | undefined,
  ) => StreamOptions | undefined
}

/** Stream once on `wire`, forwarding events to `output` until completion or a retryable image 400. */
async function forwardStreamAttempt(
  deps: StreamWithResponsesImageFallbackDeps,
  output: AssistantMessageEventStreamLike,
  model: ModelLike,
  context: ContextLike,
  wire: CommandCodeApi,
  options: StreamOptions | undefined,
  catalogModel: CommandCodeModel | undefined,
): Promise<"success" | "incomplete" | "retry" | "forced-error" | "terminal-error"> {
  let lastStatus: number | undefined
  const attemptOptions: StreamOptions = {
    ...deps.buildOptionsForWire(wire, options),
    onResponse: async (response, respondedModel) => {
      lastStatus = response.status
      await options?.onResponse?.(response, respondedModel)
    },
  }
  const hostModel = deps.buildModelForWire(model, catalogModel, wire)
  const hasImages = contextHasImages(context)
  const choice = endpointChoiceForModel(model.id, deps.routing())

  const handleResponsesImageFailure = (
    message: string,
    errorEvent?: AssistantMessageEvent & { type: "error" },
  ): "retry" | "forced-error" | undefined => {
    if (wire !== "openai-responses" || !isResponsesWireImageRejection(message, lastStatus)) {
      return undefined
    }
    if (imageFallbackAllowed(choice, catalogModel, hasImages)) return "retry"
    if (choice === "responses" && hasImages) {
      const base =
        errorEvent?.error ??
        ({
          role: "assistant",
          content: [],
          api: hostModel.api,
          provider: hostModel.provider,
          model: hostModel.id,
          usage: {
            input: 0,
            output: 0,
            cacheRead: 0,
            cacheWrite: 0,
            totalTokens: 0,
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
          },
          stopReason: "error",
          timestamp: Date.now(),
        } as const)
      output.push({
        type: "error",
        reason: "error",
        error: {
          ...base,
          errorMessage: forcedResponsesImageErrorMessage(model.id, message),
        },
      })
      return "forced-error"
    }
    return undefined
  }

  let sawDone = false
  try {
    for await (const event of deps.streamNative(hostModel, context, attemptOptions)) {
      if (event.type === "error") {
        const message = event.error.errorMessage ?? ""
        const handled = handleResponsesImageFailure(message, event)
        if (handled === "retry") return "retry"
        if (handled === "forced-error") return "forced-error"
        output.push(event)
        return "terminal-error"
      }
      if (event.type === "done") sawDone = true
      output.push(event)
    }
    return sawDone ? "success" : "incomplete"
  } catch (error) {
    if (options?.signal?.aborted) throw error
    const message = error instanceof Error ? error.message : String(error)
    const handled = handleResponsesImageFailure(message)
    if (handled === "retry") return "retry"
    if (handled === "forced-error") return "forced-error"
    throw error
  }
}

export function streamWithResponsesImageFallback(
  deps: StreamWithResponsesImageFallbackDeps,
  model: ModelLike,
  context: ContextLike,
  options?: StreamOptions,
): AssistantMessageEventStreamLike {
  const output = deps.createStream()
  const catalogModel = deps.resolveCatalogModel(model.id)
  const hasImages = contextHasImages(context)
  const routing = deps.routing()
  let wire = resolveWireWithImageFallback({
    catalogModel,
    modelId: model.id,
    routing,
    hasImages,
    cache: deps.cache,
  })
  let rememberOnSuccess = false

  const run = async () => {
    let retried = false
    while (true) {
      const outcome = await forwardStreamAttempt(
        deps,
        output,
        model,
        context,
        wire,
        options,
        catalogModel,
      )
      if (outcome === "retry" && !retried) {
        retried = true
        rememberOnSuccess = true
        wire = "openai-completions"
        continue
      }
      if (outcome === "success" && rememberOnSuccess) {
        deps.cache.rememberSuccessfulFallback(model.id)
      }
      break
    }
  }

  run()
    .catch((error: unknown) => {
      const aborted = options?.signal?.aborted === true
      const message = error instanceof Error ? error.message : String(error)
      output.push({
        type: "error",
        reason: aborted ? "aborted" : "error",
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
          stopReason: aborted ? "aborted" : "error",
          errorMessage: message,
          timestamp: Date.now(),
        },
      })
    })
    .finally(() => output.end())

  return output
}

/** Test helper: classify a single event as requiring fallback without running a stream. */
export function eventRequestsResponsesImageFallback(
  event: AssistantMessageEvent,
  wire: CommandCodeApi,
  choice: EndpointChoice,
  catalogModel: CommandCodeModel | undefined,
  context: ContextLike,
  status?: number,
): boolean {
  if (event.type !== "error") return false
  return (
    wire === "openai-responses" &&
    imageFallbackAllowed(choice, catalogModel, contextHasImages(context)) &&
    isResponsesWireImageRejection(event.error.errorMessage, status)
  )
}