/**
 * Loads before the Command Code provider and issues two compat-registry streams
 * with a blank options.sessionId on every session_start (initial and after
 * new_session), mirroring a sibling extension that warms compat before tracking
 * exists.
 */

// @ts-expect-error pi resolves this peer package at load time.
import * as compatModule from "@earendil-works/pi-ai/compat"

interface EarlyCompatModel {
  provider?: string
  id?: string
}

interface EarlyCompatModelRegistry {
  find(provider: string, id: string): EarlyCompatModel | undefined
}

interface EarlyCompatContext {
  model?: EarlyCompatModel
  modelRegistry: EarlyCompatModelRegistry
  ui: { notify(message: string, level: "info" | "error"): void }
}

const DEFAULT_TEST_MODEL = process.env.COMMANDCODE_TEST_MODEL ?? "gpt-5.4"

function resolveCommandCodeModel(ctx: EarlyCompatContext): EarlyCompatModel | undefined {
  if (ctx.model?.provider === "commandcode") return ctx.model
  return ctx.modelRegistry.find("commandcode", DEFAULT_TEST_MODEL)
}

interface EarlyCompatStreamResult {
  result(): Promise<unknown>
}

interface EarlyCompatModule {
  streamSimple(
    model: unknown,
    context: unknown,
    options?: { sessionId?: string },
  ): EarlyCompatStreamResult
}

interface EarlyCompatExtensionApi {
  on(
    event: "session_start",
    handler: (_event: unknown, ctx: EarlyCompatContext) => void | Promise<void>,
  ): void
}

const compat = compatModule as EarlyCompatModule

export default function earlyCompatSiblingExtension(pi: EarlyCompatExtensionApi): void {
  pi.on("session_start", async (_event, ctx) => {
    const model = resolveCommandCodeModel(ctx)
    if (!model) {
      ctx.ui.notify("early-compat-sibling:missing-model", "error")
      return
    }
    for (let index = 0; index < 2; index += 1) {
      await compat
        .streamSimple(
          model,
          {
            messages: [
              { role: "user", content: `early-compat-sibling-${index}`, timestamp: Date.now() },
            ],
          },
          { sessionId: "" },
        )
        .result()
    }
    ctx.ui.notify("early-compat-sibling:done", "info")
  })
}
