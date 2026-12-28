import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { describe, it } from "node:test"

import {
  MODEL_COSTS,
  PRICING_LAST_VERIFIED,
  PRICING_SOURCE_URL,
  TEMPORARY_PRICING,
} from "../src/pricing.ts"

interface ModelCatalogSnapshot {
  fetchedAt: string
  source: string
  modelIds: string[]
}

interface PricingSnapshot {
  verifiedAt: string
  source: string
  tierPolicy: string
  tiers: Record<string, [number, number, number, number, number][]>
  costs: Record<string, [number, number, number, number]>
}

const fixtureUrl = new URL("./fixtures/commandcode-model-ids.json", import.meta.url)
const fixture = JSON.parse(await readFile(fixtureUrl, "utf-8")) as ModelCatalogSnapshot
const pricingFixtureUrl = new URL("./fixtures/commandcode-pricing.json", import.meta.url)
const pricingFixture = JSON.parse(await readFile(pricingFixtureUrl, "utf-8")) as PricingSnapshot
const freeModels = new Set([
  "recursive/flint-v1.1:free",
  "reflection/beam-contributor:free",
  "stealth/glyph-cluster:free",
  "stealth/crux-alpha:free",
])

function assertCost(
  modelId: string,
  expected: { input: number; output: number; cacheRead: number; cacheWrite: number },
) {
  const cost = MODEL_COSTS[modelId]
  assert.ok(cost, `${modelId} should have pricing`)
  assert.deepEqual(
    {
      input: cost.input,
      output: cost.output,
      cacheRead: cost.cacheRead,
      cacheWrite: cost.cacheWrite,
    },
    expected,
    `${modelId} base pricing should match the source`,
  )
}

describe("MODEL_COSTS pricing overlay", () => {
  it("covers the current Command Code model catalog snapshot", () => {
    assert.equal(fixture.source, "https://api.commandcode.ai/provider/v1/models")
    assert.match(fixture.fetchedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
    assert.equal(new Date(fixture.fetchedAt).toISOString(), fixture.fetchedAt)

    const catalogIds = [...fixture.modelIds].sort()
    const pricedIds = Object.keys(MODEL_COSTS).sort()
    assert.deepEqual(pricedIds, catalogIds)
  })

  it("matches the verified official pricing snapshot", () => {
    assert.equal(pricingFixture.verifiedAt, PRICING_LAST_VERIFIED)
    assert.equal(pricingFixture.source, PRICING_SOURCE_URL)
    assert.match(pricingFixture.tierPolicy, /request-wide input tiers/)

    const expected = Object.fromEntries(
      Object.entries(pricingFixture.costs).map(
        ([modelId, [input, output, cacheRead, cacheWrite]]) => [
          modelId,
          {
            input,
            output,
            cacheRead,
            cacheWrite,
            ...(pricingFixture.tiers[modelId]
              ? {
                  tiers: pricingFixture.tiers[modelId].map(
                    ([inputTokensAbove, tierInput, tierOutput, tierCacheRead, tierCacheWrite]) => ({
                      inputTokensAbove,
                      input: tierInput,
                      output: tierOutput,
                      cacheRead: tierCacheRead,
                      cacheWrite: tierCacheWrite,
                    }),
                  ),
                }
              : {}),
          },
        ],
      ),
    )
    assert.deepEqual(MODEL_COSTS, expected)
  })

  it("matches reviewed MiniMax M3.1 Flash and Ornith rates after their free promotions ended", () => {
    assertCost("minimax/minimax-m3.1-flash", {
      input: 0.15,
      output: 0.6,
      cacheRead: 0.015,
      cacheWrite: 0,
    })
    assertCost("ornith/ornith-1.5-122b", {
      input: 0.16,
      output: 0.64,
      cacheRead: 0.02,
      cacheWrite: 0,
    })
    // Both free promotions ended on 2026-10-22 and the API dropped the models.
    assert.equal(MODEL_COSTS["minimax/minimax-m3.1-flash:free"], undefined)
    assert.equal(MODEL_COSTS["ornith/ornith-1.5-122b:free"], undefined)
  })

  it("retires stealth previews that left the API", () => {
    // Crouton Alpha and Beam's free pool stopped advertising before 2026-11-11.
    assert.equal(MODEL_COSTS["stealth/crouton-alpha"], undefined)
    assert.equal(MODEL_COSTS["reflection/beam:free"], undefined)
  })

  it("prices Ling 3.1 Flash 1019 after its free preview ends", () => {
    assertCost("inclusionai/ling-3.1-flash-1019", {
      input: 0.3,
      output: 0.9,
      cacheRead: 0.06,
      cacheWrite: 0,
    })
    assert.equal(MODEL_COSTS["inclusionai/ling-3.1-flash-1019:free"], undefined)
    assert.ok(
      !TEMPORARY_PRICING.some((pricing) =>
        pricing.models.includes("inclusionai/ling-3.1-flash-1019:free"),
      ),
      "the retired free preview should not retain an expiry guard",
    )
    // The existing paid sibling keeps its own list price.
    assertCost("inclusionai/ling-3.1-flash", {
      input: 0.3,
      output: 0.9,
      cacheRead: 0.06,
      cacheWrite: 0,
    })
  })

  it("uses non-zero prices except for models documented as free", () => {
    for (const [modelId, cost] of Object.entries(MODEL_COSTS)) {
      assert.ok(cost.input >= 0, `${modelId} input cost should be non-negative`)
      assert.ok(cost.output >= 0, `${modelId} output cost should be non-negative`)
      assert.ok(cost.cacheRead >= 0, `${modelId} cache-read cost should be non-negative`)
      assert.ok(cost.cacheWrite >= 0, `${modelId} cache-write cost should be non-negative`)

      const allZero = Object.values(cost).every((value) => value === 0)
      assert.equal(
        allZero,
        freeModels.has(modelId),
        `${modelId} free-model status should be explicit`,
      )
    }
  })

  it("matches corrected official rates", () => {
    assertCost("deepseek/deepseek-v4-pro", {
      input: 0.66,
      output: 1.98,
      cacheRead: 0.022,
      cacheWrite: 0,
    })
    assertCost("deepseek/deepseek-v4-flash", {
      input: 0.15,
      output: 0.6,
      cacheRead: 0.003,
      cacheWrite: 0,
    })
    assertCost("deepseek/deepseek-v4.1-flash", {
      input: 0.15,
      output: 0.6,
      cacheRead: 0.003,
      cacheWrite: 0,
    })
    assertCost("deepseek/deepseek-v4.1-flash-ultrafast", {
      input: 0.375,
      output: 1.5,
      cacheRead: 0.0075,
      cacheWrite: 0,
    })
    assertCost("stepfun/Step-3.5-Flash", {
      input: 0.09,
      output: 0.3,
      cacheRead: 0.02,
      cacheWrite: 0,
    })
    assertCost("Qwen/Qwen3.7-Max", {
      input: 2.5,
      output: 7.5,
      cacheRead: 0.5,
      cacheWrite: 3.13,
    })
    assertCost("moonshotai/Kimi-K3.2-Flash", {
      input: 0.3,
      output: 1.2,
      cacheRead: 0.006,
      cacheWrite: 0.3,
    })
    assertCost("moonshotai/Kimi-K3.1-Pro", {
      input: 2,
      output: 10,
      cacheRead: 0.2,
      cacheWrite: 0,
    })
    assertCost("MiniMaxAI/MiniMax-M2.5", {
      input: 0.3,
      output: 1.2,
      cacheRead: 0.03,
      cacheWrite: 0,
    })
    assertCost("Qwen/Qwen3.8-27B", {
      input: 0.4,
      output: 3,
      cacheRead: 0.04,
      cacheWrite: 0,
    })
    assertCost("Qwen/Qwen3.8-Flash", {
      input: 0.16,
      output: 0.47,
      cacheRead: 0.016,
      cacheWrite: 0,
    })
    assertCost("z-ai/glm-5.3-flash", {
      input: 0.15,
      output: 0.5,
      cacheRead: 0.03,
      cacheWrite: 0,
    })
    assertCost("tencent/hy4-preview", {
      input: 0.834,
      output: 2.501,
      cacheRead: 0.042,
      cacheWrite: 0,
    })
    assertCost("google/gemini-3.7-flash", {
      input: 1.5,
      output: 7.5,
      cacheRead: 0.15,
      cacheWrite: 0.08334,
    })
    assertCost("claude-fable-5-1", {
      input: 10,
      output: 50,
      cacheRead: 0.25,
      cacheWrite: 12.5,
    })
    assertCost("deepseek/deepseek-v4-flash-fast", {
      input: 0.28,
      output: 0.56,
      cacheRead: 0.07,
      cacheWrite: 0,
    })
  })

  it("uses reviewed rates for the November catalog additions", () => {
    assertCost("claude-fable-5-2", { input: 8, output: 40, cacheRead: 0.2, cacheWrite: 10 })
    assertCost("google/gemini-4-carbon", {
      input: 2,
      output: 10,
      cacheRead: 0.1,
      cacheWrite: 0,
    })
    assertCost("meta/muse-ember", {
      input: 0.1,
      output: 0.5,
      cacheRead: 0.004,
      cacheWrite: 0,
    })
    assertCost("Qwen/Qwen4-Max", {
      input: 1.5,
      output: 4.5,
      cacheRead: 0.075,
      cacheWrite: 1.875,
    })
    assertCost("tencent/hy4-flash", {
      input: 0.07,
      output: 0.281,
      cacheRead: 0.003,
      cacheWrite: 0,
    })
  })

  it("prices Flint as free during its undated free tier", () => {
    assertCost("recursive/flint-v1.1:free", {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
    })
    assert.equal(MODEL_COSTS["recursive/flint-v1.0:free"], undefined)
    assert.ok(
      !TEMPORARY_PRICING.some((pricing) => pricing.models.includes("recursive/flint-v1.1:free")),
      "the source publishes no fixed expiry for this free tier",
    )
  })

  it("prices SubQ Savant 1.4 and Muse Ember 1.1 using the December 2026 catalog", () => {
    assertCost("subquadratic/subq-savant-1.4", {
      input: 0.1,
      output: 0.5,
      cacheRead: 0.01,
      cacheWrite: 0,
    })
    for (const id of ["meta/muse-ember-1.1:free", "stealth/tinsel-alpha:free"]) {
      assert.equal(MODEL_COSTS[id], undefined)
      assert.ok(!TEMPORARY_PRICING.some((pricing) => pricing.models.includes(id)))
    }

    assertCost("meta/muse-ember-1.1", {
      input: 0.07,
      output: 0.35,
      cacheRead: 0.002,
      cacheWrite: 0,
    })
  })

  it("uses the published Mistral 5 Flash and Nano rates", () => {
    assertCost("mistral/mistral-5-flash", {
      input: 0.21,
      output: 0.6,
      cacheRead: 0.025,
      cacheWrite: 0,
    })
    assertCost("mistral/mistral-5-nano", {
      input: 0.105,
      output: 0.3,
      cacheRead: 0.0125,
      cacheWrite: 0,
    })
  })

  it("uses the published Gemini Helium rates", () => {
    assertCost("google/gemini-helium", {
      input: 1.5,
      output: 7.5,
      cacheRead: 0.075,
      cacheWrite: 0,
    })
    assert.equal(MODEL_COSTS["google/gemini-helium"]?.tiers, undefined)
  })

  it("uses the published Claude Sonnet 5.6, Claude Opus 5.6 and SubQ Savant 1.5 rates", () => {
    assertCost("claude-sonnet-5-6", { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 })
    assertCost("claude-opus-5-6", { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 })
    assertCost("subquadratic/subq-savant-1.5", {
      input: 0.1,
      output: 0.5,
      cacheRead: 0.01,
      cacheWrite: 0,
    })
  })

  it("uses the published HY4.1 Flash rates without a separate cache-write estimate", () => {
    assertCost("tencent/hy4.1-flash", {
      input: 0.07,
      output: 0.281,
      cacheRead: 0.003,
      cacheWrite: 0,
    })
    assert.equal(MODEL_COSTS["tencent/hy4.1-flash"]?.tiers, undefined)
  })

  it("tracks the renewed Crux Alpha free preview through its published cutoff", () => {
    const id = "stealth/crux-alpha:free"
    assertCost(id, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 })
    const promo = TEMPORARY_PRICING.find(({ models }) => models.includes(id))
    assert.equal(promo?.expiresAt, "2027-01-05T00:00:00Z")
  })

  it("drops the expired SubQ free variant and delisted Muse Spark contributor pricing", () => {
    for (const id of [
      "meta/muse-spark-1.2-contributor",
      "meta/muse-spark-1.3-contributor",
      "subquadratic/subq-savant-1.4:free",
    ]) {
      assert.equal(MODEL_COSTS[id], undefined)
      assert.ok(!TEMPORARY_PRICING.some((pricing) => pricing.models.includes(id)))
    }
  })

  it("uses the official Inkling 2 Mini rates and drops the retired free model", () => {
    assertCost("thinkingmachines/inkling-2-mini", {
      input: 0.075,
      output: 0.3,
      cacheRead: 0.015,
      cacheWrite: 0,
    })
    assert.equal(MODEL_COSTS["thinkingmachines/inkling-2-small:free"], undefined)
  })

  it("uses the documented base rates for context-dependent models", () => {
    assertCost("Qwen/Qwen3.6-Plus", { input: 0.5, output: 3, cacheRead: 0.1, cacheWrite: 0 })
    assert.deepEqual(MODEL_COSTS["Qwen/Qwen3.6-Plus"]?.tiers, [
      { inputTokensAbove: 256_000, input: 2, output: 6, cacheRead: 0.2, cacheWrite: 0 },
    ])
    assertCost("Qwen/Qwen3.7-Plus", {
      input: 0.4,
      output: 1.6,
      cacheRead: 0.08,
      cacheWrite: 0.5,
    })
    assertCost("Qwen/Qwen3.7-Flash", {
      input: 0.03,
      output: 0.13,
      cacheRead: 0.006,
      cacheWrite: 0.038,
    })
    assertCost("gpt-5.6-terra", {
      input: 2,
      output: 12,
      cacheRead: 0.2,
      cacheWrite: 2.5,
    })
    assertCost("gpt-5.6-luna", {
      input: 0.2,
      output: 1.2,
      cacheRead: 0.02,
      cacheWrite: 0.25,
    })
    assertCost("gpt-6.1-terra", {
      input: 1,
      output: 5,
      cacheRead: 0.05,
      cacheWrite: 1.25,
    })
    assert.deepEqual(MODEL_COSTS["gpt-6.1-terra"]?.tiers, [
      { inputTokensAbove: 272_000, input: 2, output: 7.5, cacheRead: 0.1, cacheWrite: 2.5 },
    ])
    assert.deepEqual(MODEL_COSTS["xai/grok-4.6"]?.tiers, [
      {
        inputTokensAbove: 200_000,
        input: 4,
        output: 12,
        cacheRead: 1,
        cacheWrite: 0,
      },
    ])
    assertCost("xai/grok-4.7", {
      input: 2,
      output: 6,
      cacheRead: 0.5,
      cacheWrite: 0,
    })
    assert.deepEqual(MODEL_COSTS["xai/grok-4.7"]?.tiers, [
      {
        inputTokensAbove: 200_000,
        input: 4,
        output: 12,
        cacheRead: 1,
        cacheWrite: 0,
      },
    ])
  })

  it("uses reviewed rates for the September catalog additions", () => {
    assertCost("Qwen/Qwen3.8-Omni-Flash", {
      input: 0.15,
      output: 0.47,
      cacheRead: 0.016,
      cacheWrite: 0,
    })
    assertCost("Qwen/Qwen3.8-Max-0902", { input: 2, output: 6, cacheRead: 0.25, cacheWrite: 0 })
    assertCost("google/gemini-3.8-flash", {
      input: 1.5,
      output: 7.5,
      cacheRead: 0.15,
      cacheWrite: 0,
    })
    assertCost("meta/muse-spark-1.3", { input: 1.25, output: 4.25, cacheRead: 0.15, cacheWrite: 0 })
    assertCost("deepseek/deepseek-v4-flash-vision-exp", {
      input: 0.15,
      output: 0.6,
      cacheRead: 0.003,
      cacheWrite: 0,
    })
  })

  it("uses reviewed rates for the October catalog additions", () => {
    assertCost("claude-sonnet-5-5", {
      input: 2,
      output: 10,
      cacheRead: 0.1,
      cacheWrite: 2.5,
    })
    assertCost("claude-haiku-5-5", {
      input: 0.1,
      output: 0.5,
      cacheRead: 0.01,
      cacheWrite: 0.125,
    })
    assert.deepEqual(MODEL_COSTS["claude-haiku-5-5"]?.tiers, [
      {
        inputTokensAbove: 100_000,
        input: 0.5,
        output: 2.5,
        cacheRead: 0.05,
        cacheWrite: 0.625,
      },
    ])
    assertCost("mistral/mistral-large-4", {
      input: 1.36,
      output: 4.18,
      cacheRead: 0.14,
      cacheWrite: 0,
    })
    assertCost("stealth/glyph-cluster:free", {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
    })
    assertCost("gpt-6.1-sol", { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 })
    assert.deepEqual(MODEL_COSTS["gpt-6.1-sol"]?.tiers, [
      {
        inputTokensAbove: 272_000,
        input: 4,
        output: 15,
        cacheRead: 0.2,
        cacheWrite: 5,
      },
    ])
    assertCost("deepseek/deepseek-v4.1-flash-fast", {
      input: 0.16,
      output: 0.58,
      cacheRead: 0.016,
      cacheWrite: 0,
    })
    assertCost("inclusionai/ling-3.1-flash", {
      input: 0.3,
      output: 0.9,
      cacheRead: 0.06,
      cacheWrite: 0,
    })
    assert.equal(MODEL_COSTS["inclusionai/ling-3.1-flash:free"], undefined)
  })

  it("uses reviewed rates for the mid-October catalog additions", () => {
    assertCost("google/gemini-4-argon", {
      input: 2,
      output: 10,
      cacheRead: 0.1,
      cacheWrite: 0,
    })
    assertCost("meta/muse-wonder-1.0", { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 0 })
    assertCost("Qwen/Qwen3.8-Max-Prime", { input: 4, output: 12, cacheRead: 0.5, cacheWrite: 5 })
    assertCost("nvidia/nemotron-3.5-super-vl", {
      input: 0.2,
      output: 0.5,
      cacheRead: 0.04,
      cacheWrite: 0,
    })
    assertCost("meta/muse-spark-open", {
      input: 1.25,
      output: 4.25,
      cacheRead: 0.15,
      cacheWrite: 0,
    })
    assert.equal(MODEL_COSTS["stealth/cat-jam:free"], undefined)
  })

  it("keeps the last published Ergo cache-write estimate and uses the official Step 5 rates", () => {
    assertCost("amazon/ergo-1.0", { input: 1, output: 3, cacheRead: 0.03, cacheWrite: 1.25 })
    assertCost("stepfun/Step-5", { input: 1, output: 2.7, cacheRead: 0.1, cacheWrite: 0 })
    assert.equal(MODEL_COSTS["stepfun/Step-5-Preview"], undefined)
  })

  it("tracks pricing provenance", () => {
    assert.equal(PRICING_SOURCE_URL, "https://commandcode.ai/docs/resources/pricing-limits")
    assert.equal(PRICING_LAST_VERIFIED, "2026-12-28")
  })

  it("fails once temporary pricing needs review", () => {
    const now = Date.now()
    for (const pricing of TEMPORARY_PRICING) {
      assert.match(pricing.expiresAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/)
      assert.ok(pricing.models.length > 0)
      assert.ok(
        now < Date.parse(pricing.expiresAt),
        `${pricing.description} for ${pricing.models.join(", ")} needs recheck at ${pricing.expiresAt}; refresh MODEL_COSTS`,
      )
      for (const modelId of pricing.models) {
        assert.ok(MODEL_COSTS[modelId], `${modelId} should have a temporary price entry`)
      }
    }
  })
})
