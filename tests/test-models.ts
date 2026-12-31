import assert from "node:assert/strict"
import { mkdtemp, mkdir, readFile, readdir, rm, utimes, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, it } from "node:test"

import { MODEL_EFFORT_OVERRIDES } from "../src/commandcode-catalog-overrides.ts"
import {
  COMMAND_CODE_CLI_VERSION,
  MODEL_EFFORTS as CATALOG_MODEL_EFFORTS,
} from "../src/commandcode-catalog.ts"
import {
  apiForModelId,
  baseUrlForModel,
  commandCodeModelsFromApiResponse,
  commandCodeModelsFromCache,
  DEFAULT_MODELS_TIMEOUT_MS,
  getModelsTimeoutMs,
  inputModalitiesForModel,
  loadCommandCodeModels,
  MODEL_EFFORTS,
  MODEL_INPUT_MODALITIES,
  MODEL_MAX_OUTPUT_TOKENS,
  MODEL_REASONING,
  modelSupportsImageInput,
  thinkingLevelMapForEfforts,
  thinkingMetadataForModel,
  type CommandCodeModel,
} from "../src/models.ts"

const API_RESPONSE = {
  object: "list",
  data: [
    {
      id: "Qwen/Qwen3.7-Max",
      object: "model",
      created: 1779824324,
      owned_by: "command-code",
      name: "Qwen 3.7 Max",
      context_length: 1_000_000,
    },
  ],
}

const EXPECTED_MODELS: readonly CommandCodeModel[] = [
  {
    id: "Qwen/Qwen3.7-Max",
    name: "Qwen 3.7 Max (CC)",
    api: "openai-completions",
    reasoning: true,
    contextWindow: 1_000_000,
    maxTokens: 65_536,
  },
]

function successfulFetch(): typeof fetch {
  return () =>
    Promise.resolve(
      new Response(JSON.stringify(API_RESPONSE), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    )
}

function failingFetch(message = "offline"): typeof fetch {
  return () => Promise.reject(new TypeError(message))
}

function hangingFetch(): typeof fetch {
  return (_input, init) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener(
        "abort",
        () => reject(init.signal?.reason ?? new DOMException("Aborted", "AbortError")),
        { once: true },
      )
    })
}

async function withTemporaryCache(
  run: (paths: { directory: string; cachePath: string }) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "pi-commandcode-models-"))
  try {
    await run({ directory, cachePath: join(directory, "models.json") })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

describe("commandCodeModelsFromApiResponse()", () => {
  it("converts the Provider API model list to pi models", () => {
    assert.deepEqual(commandCodeModelsFromApiResponse(API_RESPONSE), EXPECTED_MODELS)
  })

  it("routes each model to the wire its endpoints advertise", () => {
    assert.equal(
      apiForModelId("thinkingmachines/inkling-2-mini", ["/chat/completions"]),
      "openai-completions",
    )
    assert.equal(
      apiForModelId("google/gemini-4-neon", ["/chat/completions", "/responses"]),
      "openai-responses",
    )
    assert.equal(apiForModelId("claude-sonnet-4-6"), "anthropic-messages")
    assert.equal(apiForModelId("claude-sonnet-4-6", ["/messages"]), "anthropic-messages")
    // Claude never moves off Messages, even if a catalog lists Responses by mistake.
    assert.equal(
      apiForModelId("claude-sonnet-4-6", ["/messages", "/responses"]),
      "anthropic-messages",
    )
    // Without endpoint metadata, non-Claude models keep the always-available wire.
    assert.equal(apiForModelId("gpt-5.6-sol"), "openai-completions")
    assert.equal(apiForModelId("gpt-5.6-sol", []), "openai-completions")
    assert.equal(apiForModelId("gpt-5.6-sol", ["/chat/completions"]), "openai-completions")
    assert.equal(
      apiForModelId("gpt-5.6-sol", ["/chat/completions", "/responses"]),
      "openai-responses",
    )
    assert.equal(
      baseUrlForModel("https://api.commandcode.ai/provider/v1/", "openai-completions"),
      "https://api.commandcode.ai/provider/v1",
    )
    assert.equal(
      baseUrlForModel("https://api.commandcode.ai/provider/v1/", "openai-responses"),
      "https://api.commandcode.ai/provider/v1",
    )
    assert.equal(
      baseUrlForModel("https://api.commandcode.ai/provider/v1/", "anthropic-messages"),
      "https://api.commandcode.ai/provider",
    )
  })

  it("uses supported_endpoints to pick the Responses wire", () => {
    const models = commandCodeModelsFromApiResponse({
      object: "list",
      data: [
        {
          ...API_RESPONSE.data[0],
          id: "gpt-5.6-sol",
          supported_endpoints: ["/chat/completions", "/responses"],
        },
        {
          ...API_RESPONSE.data[0],
          id: "deepseek/deepseek-v4-flash-fast",
          supported_endpoints: ["/chat/completions"],
        },
        {
          ...API_RESPONSE.data[0],
          id: "claude-sonnet-4-6",
          supported_endpoints: ["/messages"],
        },
      ],
    })
    assert.deepEqual(
      models.map(({ api }) => api),
      ["openai-responses", "openai-completions", "anthropic-messages"],
    )
  })

  it(`uses the command-code@${COMMAND_CODE_CLI_VERSION} image capability catalog`, () => {
    const imageModels = Object.keys(MODEL_INPUT_MODALITIES)
    assert.ok(imageModels.length > 0)
    for (const modelId of imageModels) {
      assert.deepEqual(MODEL_INPUT_MODALITIES[modelId], ["text", "image"], modelId)
      assert.deepEqual(inputModalitiesForModel(modelId), ["text", "image"], modelId)
      assert.equal(modelSupportsImageInput(modelId), true, modelId)
    }

    const textOnlyModel = Object.keys(MODEL_REASONING).find(
      (modelId) => !(modelId in MODEL_INPUT_MODALITIES),
    )
    assert.ok(textOnlyModel, "catalog should contain at least one text-only model")
    assert.deepEqual(inputModalitiesForModel(textOnlyModel), ["text"])
    assert.equal(modelSupportsImageInput(textOnlyModel), false)
    assert.deepEqual(inputModalitiesForModel("unknown-new-model"), ["text"])
    assert.equal(modelSupportsImageInput("unknown-new-model"), false)
  })

  it("advertises the November additions from the reviewed CLI catalog", () => {
    const effortsById = {
      "claude-fable-5-2": ["low", "medium", "high", "xhigh", "max"],
      "google/gemini-4-carbon": ["low", "medium", "high"],
      "google/gemini-4-neon": ["low", "medium", "high", "xhigh"],
      "meta/muse-ember": ["low", "medium", "high", "xhigh", "max"],
      "thinkingmachines/inkling-2-mini": ["off", "low", "medium", "high", "max"],
    }
    for (const [id, efforts] of Object.entries(effortsById)) {
      assert.deepEqual(inputModalitiesForModel(id), ["text", "image"], id)
      const [model] = commandCodeModelsFromApiResponse({
        object: "list",
        data: [{ ...API_RESPONSE.data[0], id }],
      })
      assert.equal(model?.reasoning, true, id)
      assert.deepEqual(thinkingMetadataForModel(id)?.thinking?.efforts, efforts, id)
    }
    for (const id of [
      "reflection/beam:free",
      "stealth/crouton-alpha",
      "thinkingmachines/inkling-2-small:free",
    ]) {
      assert.equal(MODEL_REASONING[id], undefined, id)
      assert.equal(MODEL_EFFORTS[id], undefined, id)
      assert.equal(MODEL_MAX_OUTPUT_TOKENS[id], undefined, id)
      assert.equal(modelSupportsImageInput(id), false, id)
    }
  })

  for (const { id, name, contextLength, input, efforts } of [
    {
      id: "Qwen/Qwen4-Max",
      name: "Qwen 4 Max",
      contextLength: 1_000_000,
      input: ["text", "image"],
      efforts: ["off", "low", "high", "xhigh"],
    },
    {
      id: "tencent/hy4-flash",
      name: "Tencent Hy4 Flash",
      contextLength: 1_024_000,
      input: ["text", "image"],
      efforts: ["off", "high"],
    },
    {
      id: "recursive/flint-v1.1:free",
      name: "Flint 1.1",
      contextLength: 262_144,
      input: ["text"],
      efforts: undefined,
    },
  ]) {
    it(`advertises the reviewed CLI capabilities and API routing for ${id}`, () => {
      assert.deepEqual(inputModalitiesForModel(id), input)
      assert.equal(MODEL_REASONING[id], true)
      assert.deepEqual(MODEL_EFFORTS[id], efforts)
      assert.deepEqual(thinkingMetadataForModel(id)?.thinking?.efforts, efforts)
      assert.ok(thinkingMetadataForModel(id), "reasoning metadata must be registered")
      assert.equal(MODEL_MAX_OUTPUT_TOKENS[id], undefined, "use the default output limit")
      for (const contextWindow of [contextLength, 16_384]) {
        const models = commandCodeModelsFromApiResponse({
          object: "list",
          data: [
            {
              ...API_RESPONSE.data[0],
              id,
              name,
              context_length: contextWindow,
              supported_endpoints: ["/chat/completions", "/responses"],
            },
          ],
        })
        assert.deepEqual(models, [
          {
            id,
            name: `${name} (CC)`,
            api: "openai-responses",
            reasoning: true,
            contextWindow,
            maxTokens: Math.min(65_536, contextWindow),
          },
        ])
      }
    })
  }

  it("advertises Qwen 3.8 Omni Flash capabilities from the CLI catalog", () => {
    const id = "Qwen/Qwen3.8-Omni-Flash"
    assert.deepEqual(inputModalitiesForModel(id), ["text", "image"])
    assert.equal(MODEL_REASONING[id], true)
    assert.deepEqual(thinkingMetadataForModel(id)?.thinking?.efforts, ["low", "medium", "xhigh"])
    const models = commandCodeModelsFromApiResponse({
      object: "list",
      data: [{ ...API_RESPONSE.data[0], id }],
    })
    assert.equal(models[0]?.reasoning, true)
    assert.equal(models[0]?.maxTokens, 131_072)
  })

  it("uses the refreshed GPT-6.3 Astra, Muse Ember and SubQ metadata", () => {
    for (const [id, efforts] of [
      ["gpt-6.3-astra", ["low", "medium", "high", "xhigh", "max"]],
      ["meta/muse-ember-1.1", ["low", "medium", "high", "xhigh", "max"]],
      ["subquadratic/subq-savant-1.4", ["low", "high", "max"]],
    ] as const) {
      assert.deepEqual(inputModalitiesForModel(id), ["text", "image"])
      assert.equal(MODEL_REASONING[id], true)
      assert.deepEqual(thinkingMetadataForModel(id)?.thinking?.efforts, efforts)
    }
    assert.equal(MODEL_INPUT_MODALITIES["stealth/tinsel-alpha:free"], undefined)
    assert.equal(MODEL_REASONING["stealth/tinsel-alpha:free"], undefined)
  })

  it("advertises vision and reasoning for Mistral 5 Flash and Nano", () => {
    for (const id of ["mistral/mistral-5-flash", "mistral/mistral-5-nano"]) {
      assert.deepEqual(inputModalitiesForModel(id), ["text", "image"])
      assert.equal(MODEL_REASONING[id], true)
      assert.deepEqual(thinkingMetadataForModel(id)?.thinking?.efforts, ["low", "high", "max"])
    }
  })

  it("advertises image input and reasoning for Claude 5.6 and SubQ Savant 1.5", () => {
    for (const [id, efforts] of [
      ["claude-sonnet-5-6", ["low", "medium", "high", "xhigh", "max"]],
      ["claude-opus-5-6", ["low", "medium", "high", "xhigh", "max"]],
      ["subquadratic/subq-savant-1.5", ["low", "high", "max"]],
    ] as const) {
      assert.deepEqual(inputModalitiesForModel(id), ["text", "image"], id)
      assert.equal(MODEL_REASONING[id], true, id)
      assert.deepEqual(thinkingMetadataForModel(id)?.thinking?.efforts, efforts, id)
    }
  })

  it("advertises Kimi K3.2 Flash and HY4.1 Flash capabilities without changing routing", () => {
    for (const [id, efforts, endpoints, api] of [
      [
        "moonshotai/Kimi-K3.2-Flash",
        ["low", "medium", "high", "xhigh", "max"],
        ["/chat/completions", "/responses"],
        "openai-responses",
      ],
      ["tencent/hy4.1-flash", ["off", "high"], ["/chat/completions"], "openai-completions"],
    ] as const) {
      const [model] = commandCodeModelsFromApiResponse({
        object: "list",
        data: [{ ...API_RESPONSE.data[0], id, supported_endpoints: endpoints }],
      })
      assert.equal(model?.api, api, id)
      assert.equal(model.reasoning, true, id)
      assert.deepEqual(inputModalitiesForModel(id), ["text", "image"], id)
      assert.deepEqual(thinkingMetadataForModel(id)?.thinking?.efforts, efforts, id)
    }
    assert.equal(MODEL_INPUT_MODALITIES["moonshotai/Kimi-K2.6"], undefined)
  })

  it("advertises image input and selectable reasoning for Gemini Helium", () => {
    const id = "google/gemini-helium"
    const [model] = commandCodeModelsFromApiResponse({
      object: "list",
      data: [
        {
          ...API_RESPONSE.data[0],
          id,
          name: "Gemini Helium",
          supported_endpoints: ["/chat/completions", "/responses"],
        },
      ],
    })
    assert.equal(model?.api, "openai-responses")
    assert.equal(model.reasoning, true)
    assert.deepEqual(inputModalitiesForModel(id), ["text", "image"])
    assert.deepEqual(thinkingMetadataForModel(id)?.thinking?.efforts, [
      "low",
      "medium",
      "high",
      "xhigh",
    ])
  })

  it("advertises reasoning controls for Crux Alpha and MiMo V2.6 models", () => {
    const crux = "stealth/crux-alpha:free"
    assert.deepEqual(inputModalitiesForModel(crux), ["text", "image"])
    for (const id of [
      crux,
      "xiaomi/mimo-v2.6-flash",
      "xiaomi/mimo-v2.6-pro",
      "xiaomi/mimo-v2.6-pro-ultraspeed",
    ]) {
      assert.equal(MODEL_REASONING[id], true)
      assert.deepEqual(thinkingMetadataForModel(id)?.thinking?.efforts, ["off", "high"])
    }
  })

  it("advertises the refreshed Max Prime and paid Ling capabilities", () => {
    const qwen = "Qwen/Qwen3.8-Max-Prime"
    const ling = "inclusionai/ling-3.1-flash"
    assert.deepEqual(inputModalitiesForModel(qwen), ["text", "image"])
    assert.deepEqual(inputModalitiesForModel(ling), ["text"])
    assert.deepEqual(thinkingMetadataForModel(qwen)?.thinking?.efforts, ["low", "medium", "xhigh"])
    assert.deepEqual(thinkingMetadataForModel(ling)?.thinking?.efforts, ["low", "medium", "high"])
    const models = commandCodeModelsFromApiResponse({
      object: "list",
      data: [
        { ...API_RESPONSE.data[0], id: qwen },
        { ...API_RESPONSE.data[0], id: ling, context_length: 262_144 },
      ],
    })
    assert.deepEqual(
      models.map(({ reasoning, maxTokens }) => ({ reasoning, maxTokens })),
      [
        { reasoning: true, maxTokens: 131_072 },
        { reasoning: true, maxTokens: 32_768 },
      ],
    )
    const retired = "inclusionai/ling-3.1-flash:free"
    assert.equal(MODEL_REASONING[retired], undefined)
    assert.equal(MODEL_EFFORTS[retired], undefined)
    assert.equal(MODEL_MAX_OUTPUT_TOKENS[retired], undefined)
  })

  for (const { id, input, efforts, contextWindow, maxTokens } of [
    {
      id: "inclusionai/ling-3.1-flash-1019",
      input: ["text"],
      efforts: ["low", "medium", "high"],
      contextWindow: 1_000_000,
      maxTokens: 262_144,
    },
  ]) {
    it(`advertises the command-code@1.88.3 capabilities for ${id}`, () => {
      assert.deepEqual(inputModalitiesForModel(id), input)
      assert.equal(MODEL_REASONING[id], true)
      assert.deepEqual(MODEL_EFFORTS[id], efforts)
      assert.deepEqual(thinkingMetadataForModel(id)?.thinking?.efforts, efforts)
      assert.equal(MODEL_MAX_OUTPUT_TOKENS[id], maxTokens)
      for (const contextLength of [contextWindow, 16_384]) {
        const [model] = commandCodeModelsFromApiResponse({
          object: "list",
          data: [{ ...API_RESPONSE.data[0], id, context_length: contextLength }],
        })
        assert.equal(model?.reasoning, true)
        assert.equal(model?.contextWindow, contextLength)
        assert.equal(model?.maxTokens, Math.min(maxTokens, contextLength))
        assert.equal(model?.api, "openai-completions")
      }
    })
  }

  it("advertises MiniMax Flash and Ornith capabilities from the refreshed CLI", () => {
    const efforts = ["low", "medium", "high", "xhigh", "max"]
    for (const id of ["minimax/minimax-m3.1-flash"]) {
      assert.deepEqual(inputModalitiesForModel(id), ["text", "image"])
      assert.equal(MODEL_REASONING[id], true)
      assert.deepEqual(thinkingMetadataForModel(id)?.thinking?.efforts, efforts)
    }
    for (const id of ["ornith/ornith-1.5-122b"]) {
      assert.deepEqual(inputModalitiesForModel(id), ["text", "image"])
      assert.equal(MODEL_REASONING[id], true)
      assert.equal(MODEL_EFFORTS[id], undefined)
    }
    for (const retired of [
      "stealth/cat-jam:free",
      "minimax/minimax-m3.1-flash:free",
      "ornith/ornith-1.5-122b:free",
    ]) {
      assert.equal(MODEL_INPUT_MODALITIES[retired], undefined)
      assert.equal(MODEL_REASONING[retired], undefined)
      assert.equal(MODEL_EFFORTS[retired], undefined)
      assert.equal(MODEL_MAX_OUTPUT_TOKENS[retired], undefined)
      assert.deepEqual(inputModalitiesForModel(retired), ["text"])
    }
  })

  it("prefers host-resolved input modalities over the catalog snapshot", () => {
    // A model published upstream after the pinned CLI release is absent from the
    // generated catalog, so the host's resolved modalities must win.
    assert.deepEqual(inputModalitiesForModel("unknown-new-model"), ["text"])
    assert.deepEqual(inputModalitiesForModel("unknown-new-model", ["text", "image"]), [
      "text",
      "image",
    ])
    assert.equal(modelSupportsImageInput("unknown-new-model", ["text", "image"]), true)

    const catalogVision = Object.keys(MODEL_INPUT_MODALITIES)[0]
    // A host that narrows a catalogued vision model back to text stays authoritative.
    assert.deepEqual(inputModalitiesForModel(catalogVision, ["text"]), ["text"])
    assert.equal(modelSupportsImageInput(catalogVision, ["text"]), false)
    assert.deepEqual(inputModalitiesForModel(catalogVision, ["text", "audio"]), ["text"])
    assert.deepEqual(inputModalitiesForModel(catalogVision, ["audio"]), [])
    assert.equal(modelSupportsImageInput(catalogVision, ["audio"]), false)
    // An absent host list falls back to the catalog.
    assert.deepEqual(inputModalitiesForModel(catalogVision, []), ["text", "image"])
  })

  it("tracks reasoning independently from selectable effort levels", () => {
    const reasoningModels = Object.keys(MODEL_REASONING)
    const effortModels = Object.keys(MODEL_EFFORTS)
    assert.ok(reasoningModels.length > 0)
    assert.ok(effortModels.length > 0)
    for (const modelId of effortModels) {
      assert.equal(MODEL_REASONING[modelId], true, `${modelId} has efforts but no reasoning flag`)
    }

    const reasoningWithoutEfforts = reasoningModels.find((modelId) => !(modelId in MODEL_EFFORTS))
    assert.ok(reasoningWithoutEfforts, "catalog should contain a reasoning model without efforts")

    const models = commandCodeModelsFromApiResponse({
      object: "list",
      data: [
        { ...API_RESPONSE.data[0], id: effortModels[0] },
        { ...API_RESPONSE.data[0], id: reasoningWithoutEfforts },
        { ...API_RESPONSE.data[0], id: "new-model-without-metadata" },
      ],
    })

    assert.equal(models[0]?.reasoning, true)
    assert.equal(models[1]?.reasoning, true)
    assert.deepEqual(thinkingMetadataForModel(reasoningWithoutEfforts), {
      thinkingLevelMap: {
        minimal: null,
        low: null,
        medium: null,
        high: null,
        xhigh: null,
        max: null,
      },
    })
    assert.equal(models[2]?.reasoning, false)
  })

  it("uses model-specific output limits from the CLI catalog", () => {
    const limitedModels = Object.entries(MODEL_MAX_OUTPUT_TOKENS)
    assert.ok(limitedModels.length > 0)
    for (const [modelId, limit] of limitedModels) {
      assert.ok(Number.isInteger(limit) && limit > 0, `${modelId} has an invalid output limit`)
    }

    const [limitedId, limit] = limitedModels[0]!
    const models = commandCodeModelsFromApiResponse({
      object: "list",
      data: [
        { ...API_RESPONSE.data[0], id: limitedId, context_length: limit * 4 },
        { ...API_RESPONSE.data[0], id: limitedId, context_length: Math.floor(limit / 2) },
        { ...API_RESPONSE.data[0], id: "unknown-new-model", context_length: 256_000 },
        { ...API_RESPONSE.data[0], id: "unknown-new-model", context_length: 8_192 },
      ],
    })

    assert.deepEqual(
      models.map(({ maxTokens }) => maxTokens),
      [limit, Math.floor(limit / 2), 65_536, 8_192],
    )
  })

  it(`uses the command-code@${COMMAND_CODE_CLI_VERSION} reasoning effort catalog`, () => {
    const validEfforts = new Set(["off", "minimal", "low", "medium", "high", "xhigh", "max"])
    assert.ok(Object.keys(MODEL_EFFORTS).length > 0)
    for (const efforts of Object.values(MODEL_EFFORTS)) {
      assert.ok(efforts.length > 0)
      assert.equal(new Set(efforts).size, efforts.length)
      assert.ok(efforts.every((effort) => validEfforts.has(effort)))
    }
  })

  it("merges manual effort overrides over the generated catalog", () => {
    const validEfforts = new Set(["off", "minimal", "low", "medium", "high", "xhigh", "max"])
    // An empty override map is the healthy end state once upstream publishes every
    // level, so asserting it is non-empty made that state unreachable.
    for (const [modelId, efforts] of Object.entries(MODEL_EFFORT_OVERRIDES)) {
      assert.equal(MODEL_REASONING[modelId], true, `${modelId} override needs a reasoning flag`)
      assert.equal(
        CATALOG_MODEL_EFFORTS[modelId],
        undefined,
        `${modelId} now has upstream efforts; run npm run sync:commandcode-catalog to drop it`,
      )
      assert.ok(efforts.length > 0)
      assert.ok(efforts.every((effort) => validEfforts.has(effort)))
      assert.deepEqual(MODEL_EFFORTS[modelId], efforts)
      assert.deepEqual(thinkingMetadataForModel(modelId)?.thinking?.efforts, efforts)
    }
    for (const [modelId, efforts] of Object.entries(CATALOG_MODEL_EFFORTS)) {
      assert.deepEqual(MODEL_EFFORTS[modelId], efforts, `${modelId} upstream efforts changed`)
    }
  })

  it("builds separate canonical pi and OMP metadata", () => {
    for (const [modelId, efforts] of Object.entries(MODEL_EFFORTS)) {
      const metadata = thinkingMetadataForModel(modelId)
      assert.ok(metadata, `${modelId} should have reasoning metadata`)
      assert.ok(metadata.thinking)
      assert.equal(metadata.thinking.mode, "effort")
      assert.deepEqual(metadata.thinking.efforts, efforts)
      assert.deepEqual(
        metadata.thinking.effortMap,
        Object.fromEntries(efforts.map((effort) => [effort, effort])),
      )
      assert.equal("defaultLevel" in metadata.thinking, false)
      for (const level of ["minimal", "low", "medium", "high", "xhigh", "max"] as const) {
        const expected = efforts.includes(level)
        assert.equal(
          metadata.thinkingLevelMap[level],
          expected ? level : null,
          `${modelId} should map ${level} according to its catalog entry`,
        )
      }
    }

    assert.deepEqual(thinkingLevelMapForEfforts(MODEL_EFFORTS["deepseek/deepseek-v4-flash"]), {
      minimal: null,
      low: null,
      medium: null,
      high: "high",
      xhigh: null,
      max: "max",
    })
    assert.deepEqual(thinkingMetadataForModel("new-model-without-metadata"), undefined)
  })

  it("rejects unexpected API shapes", () => {
    assert.throws(() => commandCodeModelsFromApiResponse({ object: "list", data: [{}] }))
  })
})

describe("commandCodeModelsFromCache()", () => {
  it("accepts the current cache format", () => {
    assert.deepEqual(
      commandCodeModelsFromCache({ version: 2, models: EXPECTED_MODELS }),
      EXPECTED_MODELS,
    )
  })

  it("keeps the wire stored in the cache", () => {
    const cached = commandCodeModelsFromCache({
      version: 2,
      models: [{ ...EXPECTED_MODELS[0], id: "gpt-5.6-sol", api: "openai-responses" }],
    })
    assert.equal(cached[0]?.api, "openai-responses")
  })

  it("falls back to the id rule when the cached wire is missing or invalid", () => {
    const missing = commandCodeModelsFromCache({
      version: 2,
      models: [{ ...EXPECTED_MODELS[0], id: "gpt-5.6-sol", api: undefined }],
    })
    assert.equal(missing[0]?.api, "openai-completions")

    const invalid = commandCodeModelsFromCache({
      version: 2,
      models: [{ ...EXPECTED_MODELS[0], id: "claude-sonnet-4-6", api: "not-a-wire" }],
    })
    assert.equal(invalid[0]?.api, "anthropic-messages")
  })

  it("normalizes cached reasoning metadata from the model id", () => {
    const cached = commandCodeModelsFromCache({
      version: 2,
      models: [
        {
          ...EXPECTED_MODELS[0],
          id: "deepseek/deepseek-v4-flash",
          reasoning: false,
        },
      ],
    })
    assert.equal(cached[0]?.reasoning, true)
  })

  it("rejects empty, invalid, and unsupported caches", () => {
    assert.throws(() => commandCodeModelsFromCache({ version: 2, models: [] }))
    assert.throws(() => commandCodeModelsFromCache({ version: 1, models: EXPECTED_MODELS }))
    assert.throws(() =>
      commandCodeModelsFromCache({
        version: 2,
        models: [{ ...EXPECTED_MODELS[0], contextWindow: -1 }],
      }),
    )
  })
})

describe("model discovery configuration", () => {
  it("uses a safe default timeout and ignores invalid environment values", () => {
    assert.equal(getModelsTimeoutMs({}), DEFAULT_MODELS_TIMEOUT_MS)
    assert.equal(
      getModelsTimeoutMs({ COMMANDCODE_MODELS_TIMEOUT_MS: "0" }),
      DEFAULT_MODELS_TIMEOUT_MS,
    )
    assert.equal(
      getModelsTimeoutMs({ COMMANDCODE_MODELS_TIMEOUT_MS: "invalid" }),
      DEFAULT_MODELS_TIMEOUT_MS,
    )
    assert.equal(getModelsTimeoutMs({ COMMANDCODE_MODELS_TIMEOUT_MS: "25" }), 25)
  })
})

describe("loadCommandCodeModels()", () => {
  it("falls back to cache when live discovery times out", async () => {
    await withTemporaryCache(async ({ cachePath }) => {
      await loadCommandCodeModels({ cachePath, fetchImpl: successfulFetch() })

      const startedAt = Date.now()
      const result = await loadCommandCodeModels({
        cachePath,
        fetchImpl: hangingFetch(),
        timeoutMs: 25,
      })

      assert.ok(Date.now() - startedAt < 500)
      assert.deepEqual(result.models, EXPECTED_MODELS)
      assert.equal(result.source, "cache")
      assert.match(result.warning ?? "", /timed out after 25ms/)
      assert.match(result.warning ?? "", /Using the cached catalog/)
    })
  })

  it("preserves an external abort instead of falling back to cache", async () => {
    await withTemporaryCache(async ({ cachePath }) => {
      await loadCommandCodeModels({ cachePath, fetchImpl: successfulFetch() })
      const controller = new AbortController()
      const promise = loadCommandCodeModels({
        cachePath,
        fetchImpl: hangingFetch(),
        timeoutMs: 1_000,
        signal: controller.signal,
      })

      controller.abort(new Error("caller cancelled discovery"))

      await assert.rejects(promise, /caller cancelled discovery/)
    })
  })

  it("returns live models and writes a validated cache", async () => {
    await withTemporaryCache(async ({ cachePath }) => {
      const result = await loadCommandCodeModels({
        cachePath,
        fetchImpl: successfulFetch(),
      })

      assert.deepEqual(result, { models: EXPECTED_MODELS, source: "live" })
      assert.deepEqual(
        commandCodeModelsFromCache(JSON.parse(await readFile(cachePath, "utf-8"))),
        EXPECTED_MODELS,
      )
    })
  })

  it("uses the last valid catalog when the refresh fails", async () => {
    await withTemporaryCache(async ({ cachePath }) => {
      await loadCommandCodeModels({ cachePath, fetchImpl: successfulFetch() })

      const result = await loadCommandCodeModels({
        cachePath,
        fetchImpl: failingFetch(),
      })

      assert.deepEqual(result.models, EXPECTED_MODELS)
      assert.equal(result.source, "cache")
      assert.match(result.warning ?? "", /offline/)
      assert.match(result.warning ?? "", /Using the cached catalog/)
    })
  })

  it("starts with an empty catalog when offline without a valid cache", async () => {
    await withTemporaryCache(async ({ cachePath }) => {
      const result = await loadCommandCodeModels({
        cachePath,
        fetchImpl: failingFetch(),
      })

      assert.deepEqual(result.models, [])
      assert.equal(result.source, "empty")
      assert.match(result.warning ?? "", /no valid cached catalog/)
      assert.match(result.warning ?? "", /until \/commandcode-refresh succeeds/)
    })
  })

  it("recovers live models after an empty offline start", async () => {
    await withTemporaryCache(async ({ cachePath }) => {
      const empty = await loadCommandCodeModels({
        cachePath,
        fetchImpl: failingFetch(),
      })

      assert.equal(empty.source, "empty")
      assert.deepEqual(empty.models, [])

      const recovered = await loadCommandCodeModels({
        cachePath,
        fetchImpl: successfulFetch(),
      })

      assert.deepEqual(recovered, { models: EXPECTED_MODELS, source: "live" })
      assert.deepEqual(
        commandCodeModelsFromCache(JSON.parse(await readFile(cachePath, "utf-8"))),
        EXPECTED_MODELS,
      )
    })
  })

  it("ignores a corrupt cache after a failed refresh", async () => {
    await withTemporaryCache(async ({ cachePath }) => {
      await writeFile(cachePath, "not json", "utf-8")

      const result = await loadCommandCodeModels({
        cachePath,
        fetchImpl: failingFetch(),
      })

      assert.deepEqual(result.models, [])
      assert.equal(result.source, "empty")
      assert.match(result.warning ?? "", /Unexpected token|JSON/)
    })
  })

  it("sweeps orphaned temporary cache files when refreshing", async () => {
    await withTemporaryCache(async ({ directory, cachePath }) => {
      // Orphan left by a host killed mid-write (see #130): old pid-only name.
      const orphan = `${cachePath}.123456.tmp`
      await writeFile(orphan, "stale", "utf-8")
      const old = new Date(Date.now() - 2 * 60 * 60 * 1000)
      await utimes(orphan, old, old)
      // A concurrent host's in-progress temp file must survive the sweep.
      const concurrent = `${cachePath}.999999.tmp`
      await writeFile(concurrent, "in progress", "utf-8")

      const result = await loadCommandCodeModels({ cachePath, fetchImpl: successfulFetch() })

      assert.equal(result.source, "live")
      const entries = await readdir(directory)
      assert.ok(!entries.includes("models.json.123456.tmp"))
      assert.ok(entries.includes("models.json.999999.tmp"))
      assert.ok(
        !entries.some((entry) => entry.endsWith(".tmp") && entry !== "models.json.999999.tmp"),
      )
    })
  })

  it("keeps live models usable when the cache cannot be written", async () => {
    await withTemporaryCache(async ({ directory }) => {
      const unwritableCachePath = join(directory, "cache-directory")
      await mkdir(unwritableCachePath)

      const result = await loadCommandCodeModels({
        cachePath: unwritableCachePath,
        fetchImpl: successfulFetch(),
      })

      assert.deepEqual(result.models, EXPECTED_MODELS)
      assert.equal(result.source, "live")
      assert.match(result.warning ?? "", /could not update/)
    })
  })

  it("falls back to cache for HTTP and response parsing failures", async () => {
    await withTemporaryCache(async ({ cachePath }) => {
      await loadCommandCodeModels({ cachePath, fetchImpl: successfulFetch() })

      for (const fetchImpl of [
        (() => Promise.resolve(new Response("boom", { status: 500 }))) as typeof fetch,
        (() =>
          Promise.resolve(
            new Response("not json", {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
          )) as typeof fetch,
      ]) {
        const result = await loadCommandCodeModels({ cachePath, fetchImpl })
        assert.deepEqual(result.models, EXPECTED_MODELS)
        assert.equal(result.source, "cache")
      }
    })
  })
})
