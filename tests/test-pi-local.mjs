#!/usr/bin/env node
/**
 * Local end-to-end test: loads the real extension through the pi CLI while the
 * Command Code API is replaced by a deterministic local mock server.
 */

import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import {
  accessSync,
  constants,
  mkdtempSync,
  rmSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { delimiter, dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = dirname(fileURLToPath(import.meta.url))
// Package release checks load only the installed artifact, never the checkout.
const PROJECT_DIR = resolve(process.env.COMMANDCODE_TEST_PACKAGE_DIR ?? resolve(__dirname, ".."))
const EXT_PATH = resolve(PROJECT_DIR, "index.ts")
const COMPAT_CALLER_EXT_PATH = resolve(__dirname, "fixtures", "compat-caller-extension.ts")
const EARLY_COMPAT_SIBLING_EXT_PATH = resolve(
  __dirname,
  "fixtures",
  "early-compat-sibling-extension.ts",
)
const VETO_NEW_SESSION_EXT_PATH = resolve(__dirname, "fixtures", "veto-new-session-extension.ts")
const TEST_MODEL = "gpt-5.4"
const CLAUDE_TEST_MODEL = "claude-sonnet-4-6"
const RESPONSES_TEST_MODEL = "deepseek/deepseek-v4.1-flash-fast"

function findPiBinary() {
  if (process.env.PI_BIN) return process.env.PI_BIN
  const localBin = resolve(PROJECT_DIR, "node_modules", ".bin")
  const candidates = (process.env.PATH ?? "")
    .split(delimiter)
    .map((entry) => resolve(entry, "pi"))
    .filter((candidate) => !candidate.startsWith(localBin))
  for (const candidate of candidates) {
    try {
      accessSync(candidate, constants.X_OK)
      return candidate
    } catch {
      // Try next PATH entry.
    }
  }
  return undefined
}

const PI_BIN = findPiBinary()
if (!PI_BIN) {
  if (process.env.PI_LOCAL_REQUIRED === "1") {
    console.error("[pi-local] FAIL - pi is required but not on PATH and PI_BIN is unset")
    process.exit(1)
  }
  console.log("[pi-local] SKIP — pi is not on PATH")
  process.exit(0)
}

const piCheck = spawnSync(PI_BIN, ["--help"], { stdio: "ignore" })
if (piCheck.error) {
  if (process.env.PI_LOCAL_REQUIRED === "1") {
    console.error(`[pi-local] FAIL - pi failed to start: ${piCheck.error.message}`)
    process.exit(1)
  }
  console.log(`[pi-local] SKIP — pi failed to start: ${piCheck.error.message}`)
  process.exit(0)
}

let generateRequestCount = 0
let requestCount = 0
let modelListRequestCount = 0
let lastRequestBody
let lastRequestPath
let lastRequestHeaders = {}
// When true the Provider API answers 403 upgrade_required, as it does for
// plans without Provider API access, which must never retry /alpha/generate.
let providerUpgradeRequired = false
let modelNotInPlan = false
let overflowMode = false
let overflowRequestCount = 0
/** @type {(string | undefined)[]} */
let overflowSessionIds = []
let preTrackingCaptureMode = false
/** @type {string[]} */
let preTrackingSessionIds = []
let modelsDelayMs = 0
let includeRefreshedModel = false
let includeResponsesModel = false
let includeRegistrationCostModels = false
const REGISTRATION_COST_MODELS = [
  TEST_MODEL,
  "deepseek/deepseek-v4.1-flash",
  "Qwen/Qwen3.7-Flash",
  "cc-unknown-price-model",
]
// When set, the Responses mock holds the reasoning item open until the test
// resolves this promise, proving deltas arrive before the item completes.
let responsesReasoningGate
let malformedResponsesReasoning = false

function modelCatalog() {
  if (includeRegistrationCostModels) {
    return {
      object: "list",
      data: REGISTRATION_COST_MODELS.map((id) => ({
        id,
        name: id,
        object: "model",
        owned_by: "command-code",
        context_length: 1_000_000,
        supported_endpoints: ["/chat/completions"],
      })),
    }
  }
  const data = [
    {
      id: TEST_MODEL,
      object: "model",
      created: 1779824324,
      owned_by: "command-code",
      name: "GPT 5.4",
      context_length: 1_000_000,
      supported_endpoints: ["/chat/completions"],
    },
    {
      id: CLAUDE_TEST_MODEL,
      object: "model",
      created: 1779824324,
      owned_by: "command-code",
      name: "Claude Sonnet 4.6",
      context_length: 200_000,
      supported_endpoints: ["/messages"],
    },
    {
      id: "cc-second-model",
      object: "model",
      created: 1779824324,
      owned_by: "command-code",
      name: "Qwen 3.7 Max",
      context_length: 1_000_000,
      supported_endpoints: ["/chat/completions"],
    },
  ]
  // The Responses mock model is only served to the Responses routing test:
  // the RPC lifecycle test below asserts exact catalog counts (3, then 4).
  if (includeResponsesModel) {
    data.push({
      id: RESPONSES_TEST_MODEL,
      object: "model",
      created: 1779824324,
      owned_by: "command-code",
      name: "DeepSeek V4.1 Flash Fast",
      context_length: 1_000_000,
      supported_endpoints: ["/chat/completions", "/responses"],
    })
  }
  if (includeRefreshedModel) {
    data.push({
      id: "cc-refreshed-model",
      object: "model",
      created: 1779824324,
      owned_by: "command-code",
      name: "Refreshed Model",
      context_length: 200_000,
    })
  }
  return { object: "list", data }
}

/** Minimal OpenAI Responses stream: one assistant text message, then a terminal event. */
async function writeResponsesStream(res, text) {
  const item = {
    type: "message",
    id: "msg_mock",
    role: "assistant",
    status: "completed",
    content: [{ type: "output_text", text, annotations: [] }],
  }
  const send = (event, name) =>
    res.write(`${name ? `event: ${name}\n` : ""}data: ${JSON.stringify(event)}\n\n`)
  send({
    type: "response.created",
    response: { id: "resp_mock", object: "response", status: "in_progress", output: [] },
  })
  if (malformedResponsesReasoning) {
    send({
      type: "response.reasoning.delta",
      output_index: -1,
      delta: "synthetic-private-reasoning",
    })
  }
  const reasoningItem = {
    type: "reasoning",
    id: "rs_mock",
    summary: [],
    content: [{ type: "reasoning_text", text: "We think" }],
  }
  const textIndex = responsesReasoningGate ? 1 : 0
  if (responsesReasoningGate) {
    send({
      type: "response.output_item.added",
      output_index: 0,
      item: { type: "reasoning", id: "rs_mock", summary: [], content: [] },
    })
    send(
      {
        type: "response.reasoning.delta",
        output_index: 0,
        content_index: 0,
        item_id: "rs_mock",
        delta: "We",
      },
      "response.reasoning.delta",
    )
    send(
      {
        type: "response.reasoning.delta",
        output_index: 0,
        content_index: 0,
        item_id: "rs_mock",
        delta: " think",
      },
      "response.reasoning.delta",
    )
    await responsesReasoningGate
    send({
      type: "response.reasoning.done",
      output_index: 0,
      content_index: 0,
      item_id: "rs_mock",
      text: "We think",
    })
    send({ type: "response.output_item.done", output_index: 0, item: reasoningItem })
  }
  send({
    type: "response.output_item.added",
    output_index: textIndex,
    item: {
      type: "message",
      id: "msg_mock",
      role: "assistant",
      status: "in_progress",
      content: [],
    },
  })
  send({
    type: "response.output_text.delta",
    output_index: textIndex,
    content_index: 0,
    item_id: "msg_mock",
    delta: text,
  })
  send({
    type: "response.output_text.done",
    output_index: textIndex,
    content_index: 0,
    item_id: "msg_mock",
    text,
  })
  send({ type: "response.output_item.done", output_index: textIndex, item })
  send({
    type: "response.completed",
    response: {
      id: "resp_mock",
      object: "response",
      status: "completed",
      output: responsesReasoningGate ? [reasoningItem, item] : [item],
      usage: {
        input_tokens: 1,
        output_tokens: 1,
        total_tokens: 2,
        input_tokens_details: { cached_tokens: 0 },
        output_tokens_details: { reasoning_tokens: 0 },
      },
    },
  })
  res.end()
}

const server = createServer((req, res) => {
  // Match on the pathname only. Newer pi releases append a query string (for
  // example `/provider/v1/messages?beta=true`) when the Anthropic SDK streams,
  // and an exact URL comparison turned that into a 404 that failed every PR.
  const pathname = new URL(req.url ?? "/", "http://localhost").pathname

  if (req.method === "GET" && pathname === "/provider/v1/models") {
    modelListRequestCount += 1
    const respond = () => {
      if (res.destroyed) return
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" })
      res.end(JSON.stringify(modelCatalog()))
    }
    if (modelsDelayMs > 0) setTimeout(respond, modelsDelayMs)
    else respond()
    return
  }

  const isOpenAIRequest = req.method === "POST" && pathname === "/provider/v1/chat/completions"
  const isResponsesRequest = req.method === "POST" && pathname === "/provider/v1/responses"
  const isAnthropicRequest = req.method === "POST" && pathname === "/provider/v1/messages"
  const isGenerateRequest = req.method === "POST" && pathname === "/alpha/generate"
  if (!isOpenAIRequest && !isResponsesRequest && !isAnthropicRequest && !isGenerateRequest) {
    res.writeHead(404)
    res.end("Not found")
    return
  }

  requestCount += 1
  lastRequestPath = pathname
  if (overflowMode) overflowRequestCount += 1
  lastRequestHeaders = Object.fromEntries(
    Object.entries(req.headers).map(([key, value]) => [
      key,
      Array.isArray(value) ? value.join(", ") : (value ?? ""),
    ]),
  )
  if (overflowMode) {
    overflowSessionIds.push(lastRequestHeaders["commandcode-session-id"])
  }
  if (preTrackingCaptureMode) {
    preTrackingSessionIds.push(lastRequestHeaders["commandcode-session-id"] ?? null)
  }

  let body = ""
  req.on("data", (chunk) => {
    body += chunk.toString("utf-8")
  })
  req.on("end", () => {
    try {
      lastRequestBody = JSON.parse(body)
    } catch {
      lastRequestBody = undefined
    }

    if ((providerUpgradeRequired || modelNotInPlan) && !isGenerateRequest) {
      res.writeHead(403, { "Content-Type": "application/json; charset=utf-8" })
      res.end(
        JSON.stringify({
          error: modelNotInPlan
            ? {
                code: "FORBIDDEN",
                type: "permission_error",
                message: "MODEL_NOT_IN_PLAN: mock unavailable model",
              }
            : { code: "upgrade_required", type: "permission_error" },
        }),
      )
      return
    }

    if (isGenerateRequest) {
      generateRequestCount += 1
      res.writeHead(404)
      res.end("No internal generation endpoint")
      return
    }

    if (overflowMode && overflowRequestCount === 2) {
      res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" })
      res.end(
        JSON.stringify({
          error: {
            message: "Input exceeds context limit",
            type: "invalid_request_error",
            code: "context_length_exceeded",
          },
        }),
      )
      return
    }

    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Transfer-Encoding": "chunked",
    })
    const text = overflowMode
      ? overflowRequestCount === 1
        ? "overflow-initial"
        : overflowRequestCount === 3
          ? "compaction-summary"
          : "overflow-recovered"
      : "mock-pi-ok"
    if (isResponsesRequest) {
      writeResponsesStream(res, text).catch((error) => res.destroy(error))
      return
    }
    if (isAnthropicRequest) {
      res.write(
        `event: message_start\ndata: ${JSON.stringify({ type: "message_start", message: { id: "mock", type: "message", role: "assistant", content: [], model: CLAUDE_TEST_MODEL, stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 0 } } })}\n\n`,
      )
      res.write(
        `event: content_block_start\ndata: ${JSON.stringify({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } })}\n\n`,
      )
      res.write(
        `event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text } })}\n\n`,
      )
      res.write(
        `event: content_block_stop\ndata: ${JSON.stringify({ type: "content_block_stop", index: 0 })}\n\n`,
      )
      res.write(
        `event: message_delta\ndata: ${JSON.stringify({ type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 1 } })}\n\n`,
      )
      res.end(`event: message_stop\ndata: ${JSON.stringify({ type: "message_stop" })}\n\n`)
      return
    }

    res.write(
      `data: ${JSON.stringify({ id: "mock", object: "chat.completion.chunk", choices: [{ index: 0, delta: { role: "assistant", content: text }, finish_reason: null }] })}\n\n`,
    )
    res.write(
      `data: ${JSON.stringify({ id: "mock", object: "chat.completion.chunk", choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\n`,
    )
    res.write(
      `data: ${JSON.stringify({ id: "mock", object: "chat.completion.chunk", choices: [], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } })}\n\n`,
    )
    res.end("data: [DONE]\n\n")
  })
})

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
const address = server.address()
const port = typeof address === "object" && address ? address.port : 0
const apiBase = `http://127.0.0.1:${port}`

const tempHome = mkdtempSync(join(tmpdir(), "pi-cc-home-"))
const agentDir = join(tempHome, "custom-pi-agent")
mkdirSync(agentDir, { recursive: true })
writeFileSync(
  join(agentDir, "settings.json"),
  JSON.stringify({ compaction: { enabled: true, reserveTokens: 10, keepRecentTokens: 10 } }),
)
const env = {
  ...process.env,
  HOME: tempHome,
  USERPROFILE: tempHome,
  PI_CODING_AGENT_DIR: agentDir,
  PI_CODING_AGENT_SESSION_DIR: join(tempHome, "sessions"),
  COMMANDCODE_API_BASE: `${apiBase}/provider/v1`,
  COMMAND_CODE_API_KEY: "mock-key",
  CMD_ZDR: "1",
  COMMANDCODE_MODELS_URL: `${apiBase}/provider/v1/models`,
  COMMANDCODE_TEST_MODEL: TEST_MODEL,
}

function runPi(args, timeoutOrOptions = 30_000) {
  const options =
    typeof timeoutOrOptions === "number" ? { timeoutMs: timeoutOrOptions } : timeoutOrOptions
  const timeoutMs = options.timeoutMs ?? 30_000
  const childEnv = { ...env }
  for (const [key, value] of Object.entries(options.env ?? {})) {
    if (value === undefined) delete childEnv[key]
    else childEnv[key] = value
  }
  return new Promise((resolve) => {
    const child = spawn(PI_BIN, args, {
      cwd: options.cwd ?? PROJECT_DIR,
      env: childEnv,
      stdio: ["ignore", "pipe", "pipe"],
    })
    const waitForClose = rpcChildCloseWaiter(child)
    let stdout = ""
    let stderr = ""
    let timedOut = false
    const timer = setTimeout(async () => {
      timedOut = true
      child.kill()
      await waitForClose()
      resolve({
        code: -1,
        stdout,
        stderr: `${stderr}\nTIMEOUT after ${timeoutMs}ms`,
      })
    }, timeoutMs)
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf-8")
    })
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf-8")
    })
    child.on("close", (code) => {
      clearTimeout(timer)
      if (!timedOut) resolve({ code, stdout, stderr })
    })
  })
}

/** Observe close before shutdown so cleanup never races session-file writes. */
function rpcChildCloseWaiter(child) {
  const closed = new Promise((resolve) => child.once("close", resolve))
  return async () => {
    const timer = setTimeout(() => child.kill("SIGKILL"), 5_000)
    try {
      await closed
    } finally {
      clearTimeout(timer)
    }
  }
}

async function runRpcQuery(
  timeoutMs = 30_000,
  promptMessage = "say mock token",
  extraArgs = [],
  promptFields = {},
  options = {},
) {
  const child = spawn(
    PI_BIN,
    [
      "--no-extensions",
      "--mode",
      "rpc",
      "-e",
      EXT_PATH,
      "--provider",
      "commandcode",
      "--model",
      options.model ?? TEST_MODEL,
      ...extraArgs,
    ],
    {
      cwd: PROJECT_DIR,
      env,
      stdio: ["pipe", "pipe", "pipe"],
    },
  )

  const waitForClose = rpcChildCloseWaiter(child)
  let stdout = ""
  let stderr = ""
  let buffer = ""
  let sawPromptAccepted = false
  let sawAssistantMessage = false
  let sawTextDelta = false
  const events = []

  const done = new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill()
      resolve(false)
    }, timeoutMs)

    const finish = (ok) => {
      clearTimeout(timer)
      try {
        child.stdin.write(`${JSON.stringify({ type: "quit" })}\n`)
      } catch {
        // ignore shutdown race
      }
      child.kill()
      resolve(ok)
    }

    child.stdin.write(
      `${JSON.stringify({
        id: "prompt-1",
        type: "prompt",
        message: promptMessage,
        ...promptFields,
      })}\n`,
    )

    child.stdout.on("data", (chunk) => {
      const text = chunk.toString("utf-8")
      stdout += text
      buffer += text
      const lines = buffer.split("\n")
      buffer = lines.pop() ?? ""
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed) continue
        try {
          const event = JSON.parse(trimmed)
          events.push(event)
          options.onEvent?.(event)
          if (event.type === "response" && event.id === "prompt-1" && event.success === true) {
            sawPromptAccepted = true
          }
          if (
            event.type === "message_update" &&
            event.assistantMessageEvent?.type === "text_delta"
          ) {
            sawTextDelta = true
          }
          if (event.type === "message_end" && event.message?.role === "assistant") {
            sawAssistantMessage = true
            finish(true)
          }
        } catch {
          // ignore non-JSON output
        }
      }
    })
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf-8")
    })
    child.on("close", () => {
      if (!sawAssistantMessage) finish(false)
    })
  })

  const ok = await done
  await waitForClose()
  return {
    ok,
    stdout,
    stderr,
    events,
    sawPromptAccepted,
    sawAssistantMessage,
    sawTextDelta,
  }
}

async function runRpcExtensionCommands(timeoutMs = 30_000) {
  const child = spawn(
    PI_BIN,
    [
      "--no-extensions",
      "--mode",
      "rpc",
      "-e",
      EXT_PATH,
      "--provider",
      "commandcode",
      "--model",
      TEST_MODEL,
    ],
    {
      cwd: PROJECT_DIR,
      env,
      stdio: ["pipe", "pipe", "pipe"],
    },
  )

  const waitForClose = rpcChildCloseWaiter(child)
  let buffer = ""
  let stderr = ""
  const events = []
  const waiters = []

  const publish = (event) => {
    events.push(event)
    for (let index = waiters.length - 1; index >= 0; index -= 1) {
      const waiter = waiters[index]
      if (!waiter.predicate(event)) continue
      waiters.splice(index, 1)
      clearTimeout(waiter.timer)
      waiter.resolve(event)
    }
  }

  child.stdout.on("data", (chunk) => {
    buffer += chunk.toString("utf-8")
    const lines = buffer.split("\n")
    buffer = lines.pop() ?? ""
    for (const line of lines) {
      if (!line.trim()) continue
      try {
        publish(JSON.parse(line))
      } catch {
        // Ignore non-JSON output.
      }
    }
  })
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString("utf-8")
  })

  const waitFor = (predicate, fromIndex = 0) =>
    new Promise((resolve, reject) => {
      const existing = events.slice(fromIndex).find(predicate)
      if (existing) {
        resolve(existing)
        return
      }
      const timer = setTimeout(() => {
        const index = waiters.findIndex((waiter) => waiter.timer === timer)
        if (index >= 0) waiters.splice(index, 1)
        reject(new Error(`RPC event timeout. stderr: ${stderr.slice(-500)}`))
      }, timeoutMs)
      waiters.push({ predicate, resolve, timer })
    })

  const send = (value) => child.stdin.write(`${JSON.stringify(value)}\n`)

  try {
    send({ id: "commands", type: "get_commands" })
    const commandsResponse = await waitFor(
      (event) => event.type === "response" && event.id === "commands",
    )
    const commandNames = commandsResponse.data?.commands?.map((command) => command.name) ?? []

    // The cached catalog registers immediately and refreshes in the
    // background. `/commandcode-refresh` coalesces with an in-flight refresh,
    // so the status must report the startup refresh as finished before the
    // catalog is changed; otherwise the command reports the old catalog.
    let statusBefore
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const id = `status-before-${attempt}`
      const fromIndex = events.length
      send({ id, type: "prompt", message: "/commandcode-status" })
      await waitFor((event) => event.type === "response" && event.id === id && event.success)
      statusBefore = await waitFor(
        (event) =>
          event.type === "extension_ui_request" &&
          event.method === "notify" &&
          typeof event.message === "string" &&
          event.message.includes("model count: 3"),
        fromIndex,
      )
      if (/source: live[\s\S]*refresh: idle/.test(statusBefore.message)) break
      await new Promise((resolve) => setTimeout(resolve, 100))
    }

    const promptAndPath = async (id) => {
      const fromIndex = events.length
      send({ id, type: "prompt", message: "say mock token" })
      await waitFor(
        (event) => event.type === "response" && event.id === id && event.success,
        fromIndex,
      )
      await waitFor((event) => event.type === "agent_end", fromIndex)
      return lastRequestPath
    }
    providerUpgradeRequired = true
    const beforeDeniedRequests = requestCount
    const beforeDeniedEvents = events.length
    assert.equal(await promptAndPath("go-probe"), "/provider/v1/chat/completions")
    assert.equal(requestCount, beforeDeniedRequests + 1)
    assert.equal(generateRequestCount, 0)
    const deniedMessage = events
      .slice(beforeDeniedEvents)
      .find((event) => event.type === "message_end" && event.message?.role === "assistant")
    assert.match(deniedMessage?.message?.errorMessage ?? "", /Provider API access is required/)
    providerUpgradeRequired = false
    assert.equal(await promptAndPath("entitled-retry"), "/provider/v1/chat/completions")

    includeRefreshedModel = true
    send({ id: "refresh", type: "prompt", message: "/commandcode-refresh" })
    await waitFor((event) => event.type === "response" && event.id === "refresh" && event.success)
    const refreshNotification = await waitFor(
      (event) =>
        event.type === "extension_ui_request" &&
        event.method === "notify" &&
        typeof event.message === "string" &&
        event.message.includes("4 models from live"),
    )

    send({ id: "status-after", type: "prompt", message: "/commandcode-status" })
    await waitFor(
      (event) => event.type === "response" && event.id === "status-after" && event.success,
    )
    const statusAfter = await waitFor(
      (event) =>
        event.type === "extension_ui_request" &&
        event.method === "notify" &&
        typeof event.message === "string" &&
        event.message.includes("model count: 4"),
    )

    assert.match(statusAfter.message, /transport: unknown/)
    assert.equal(await promptAndPath("upgraded-probe"), "/provider/v1/chat/completions")

    // Exercise the actual index.ts warning slot through one persistent host.
    includeResponsesModel = true
    let fromIndex = events.length
    send({ id: "warning-catalog", type: "prompt", message: "/commandcode-refresh" })
    await waitFor(
      (event) =>
        event.type === "extension_ui_request" &&
        event.method === "notify" &&
        /5 models from live/.test(event.message ?? ""),
      fromIndex,
    )
    const selectModel = async (model) => {
      const id = `select-${events.length}`
      send({ id, type: "set_model", provider: "commandcode", modelId: model })
      await waitFor((event) => event.type === "response" && event.id === id && event.success)
    }
    const prompt = async () => {
      const start = events.length
      send({ id: `prompt-${start}`, type: "prompt", message: "say mock token" })
      await waitFor((event) => event.type === "agent_end", start)
    }
    const status = async () => {
      const start = events.length
      send({ id: `status-${start}`, type: "prompt", message: "/commandcode-status" })
      return (
        await waitFor(
          (event) =>
            event.type === "extension_ui_request" &&
            event.method === "notify" &&
            /model count: 5/.test(event.message ?? ""),
          start,
        )
      ).message
    }
    await selectModel(RESPONSES_TEST_MODEL)
    malformedResponsesReasoning = true
    await prompt()
    assert.match(await status(), /stream warning:/)
    assert.doesNotMatch(await status(), /synthetic-private-reasoning/)
    malformedResponsesReasoning = false
    await selectModel(TEST_MODEL)
    await prompt()
    assert.match(await status(), /stream warning:/, "Completions does not reset the Responses slot")
    await selectModel(RESPONSES_TEST_MODEL)
    await prompt()
    assert.doesNotMatch(await status(), /stream warning:/, "next Responses request resets the slot")

    send({ id: "safe-diagnostics", type: "prompt", message: "/commandcode-diagnostics" })
    const report = await waitFor(
      (event) => event.type === "extension_ui_request" && event.message?.startsWith("plugin:"),
    )
    assert.match(report.message, /host: pi/)
    assert.match(report.message, /catalog CLI:/)
    assert.match(report.message, /route: provider\/openai-responses/)
    assert.match(report.message, /"endpoint":"\/provider\/v1\/responses"/)
    assert.match(report.message, /"status":200/)
    assert.match(report.message, /"attempts":[1-9]\d*/)
    assert.match(report.message, /"outcome":"done"/)
    assert.doesNotMatch(report.message, /cache path:|https?:|file:|mock-key|Bearer/)
    assert.ok(commandNames.includes("commandcode-diagnostics"))
    return {
      commandNames,
      statusBefore: statusBefore.message,
      refreshNotification: refreshNotification.message,
      statusAfter: statusAfter.message,
      stderr,
    }
  } finally {
    providerUpgradeRequired = false
    malformedResponsesReasoning = false
    includeResponsesModel = false
    child.kill()
    await waitForClose()
  }
}

async function runRpcZdrCommand(timeoutMs = 30_000) {
  const child = spawn(
    PI_BIN,
    [
      "--no-extensions",
      "--mode",
      "rpc",
      "-e",
      EXT_PATH,
      "--provider",
      "commandcode",
      "--model",
      TEST_MODEL,
    ],
    {
      cwd: PROJECT_DIR,
      env: { ...env, CMD_ZDR: undefined, COMMANDCODE_ZDR: undefined },
      stdio: ["pipe", "pipe", "pipe"],
    },
  )
  const waitForClose = rpcChildCloseWaiter(child)
  let buffer = ""
  let stderr = ""
  const events = []
  child.stdout.on("data", (chunk) => {
    buffer += chunk.toString("utf-8")
    const lines = buffer.split("\n")
    buffer = lines.pop() ?? ""
    for (const line of lines) {
      try {
        events.push(JSON.parse(line))
      } catch {
        // Ignore non-JSON output.
      }
    }
  })
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString("utf-8")
  })
  const waitFor = async (predicate, fromIndex = 0) => {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      const found = events.slice(fromIndex).find(predicate)
      if (found) return found
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
    throw new Error(`RPC event timeout. stderr: ${stderr.slice(-500)}`)
  }
  const send = (value) => child.stdin.write(`${JSON.stringify(value)}\n`)
  const prompt = async (message, until) => {
    const start = events.length
    send({ id: `p-${start}`, type: "prompt", message })
    await waitFor((event) => event.type === "response" && event.id === `p-${start}`, start)
    return waitFor(until, start)
  }
  // Asserts on the next outgoing HTTP request, not only on the notification.
  const nextRequestHeader = async () => {
    lastRequestHeaders = {}
    await prompt("say mock token", (event) => event.type === "agent_end")
    return lastRequestHeaders["x-cmd-zdr"]
  }
  const command = async (name) =>
    (
      await prompt(
        name,
        (event) =>
          event.type === "extension_ui_request" &&
          event.method === "notify" &&
          /zero data retention/.test(event.message ?? ""),
      )
    ).message
  try {
    // Wait for the cached catalog so the command can re-register.
    await prompt("/commandcode-status", (event) => /model count: 3/.test(event.message ?? ""))
    assert.equal(await nextRequestHeader(), undefined)
    assert.match(await command("/commandcode-zdr on"), /on \(settings\.json/)
    assert.equal(await nextRequestHeader(), "1")
    assert.match(await command("/commandcode-zdr off"), /off/)
    assert.equal(await nextRequestHeader(), undefined)
  } finally {
    child.kill()
    await waitForClose()
  }
}

async function runRpcEarlyCompatSibling(timeoutMs = 60_000) {
  preTrackingCaptureMode = true
  preTrackingSessionIds = []
  requestCount = 0
  const child = spawn(
    PI_BIN,
    [
      "--no-extensions",
      "--mode",
      "rpc",
      "-e",
      EARLY_COMPAT_SIBLING_EXT_PATH,
      "-e",
      EXT_PATH,
      "--provider",
      "commandcode",
      "--model",
      TEST_MODEL,
    ],
    {
      cwd: PROJECT_DIR,
      env,
      stdio: ["pipe", "pipe", "pipe"],
    },
  )

  const waitForClose = rpcChildCloseWaiter(child)
  let buffer = ""
  let stderr = ""
  const events = []
  const waiters = []

  const publish = (event) => {
    events.push(event)
    for (let index = waiters.length - 1; index >= 0; index -= 1) {
      const waiter = waiters[index]
      if (!waiter.predicate(event)) continue
      waiters.splice(index, 1)
      clearTimeout(waiter.timer)
      waiter.resolve(event)
    }
  }

  child.stdout.on("data", (chunk) => {
    buffer += chunk.toString("utf-8")
    const lines = buffer.split("\n")
    buffer = lines.pop() ?? ""
    for (const line of lines) {
      if (!line.trim()) continue
      try {
        publish(JSON.parse(line))
      } catch {
        // Ignore non-JSON output.
      }
    }
  })
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString("utf-8")
  })

  const waitFor = (predicate, fromIndex = 0) =>
    new Promise((resolve, reject) => {
      const existing = events.slice(fromIndex).find(predicate)
      if (existing) {
        resolve(existing)
        return
      }
      const timer = setTimeout(() => {
        const index = waiters.findIndex((waiter) => waiter.timer === timer)
        if (index >= 0) waiters.splice(index, 1)
        reject(new Error(`early-compat RPC timeout. stderr: ${stderr.slice(-800)}`))
      }, timeoutMs)
      waiters.push({ predicate, resolve, timer })
    })

  const send = (value) => child.stdin.write(`${JSON.stringify(value)}\n`)

  const waitCapturedSessionIds = (count, fromLength = 0) =>
    new Promise((resolve, reject) => {
      const deadline = Date.now() + timeoutMs
      const tick = () => {
        const observed = preTrackingSessionIds.slice(fromLength).filter(Boolean).length
        if (observed >= count) {
          resolve()
          return
        }
        if (Date.now() > deadline) {
          reject(
            new Error(
              `expected ${count} captured session ids from ${fromLength}, got ${observed}: ${JSON.stringify(preTrackingSessionIds)}; stderr: ${stderr.slice(-800)}`,
            ),
          )
          return
        }
        setTimeout(tick, 25)
      }
      tick()
    })

  const getSessionId = async (id) => {
    const fromIndex = events.length
    send({ id, type: "get_state" })
    const response = await waitFor(
      (event) => event.type === "response" && event.id === id && event.success,
      fromIndex,
    )
    return response.data?.sessionId
  }

  try {
    await waitCapturedSessionIds(2)
    assert.equal(preTrackingSessionIds.length, 2, JSON.stringify(preTrackingSessionIds))
    assert.equal(preTrackingSessionIds[0], preTrackingSessionIds[1])

    const firstPiSessionId = await getSessionId("state-initial")
    assert.ok(firstPiSessionId)
    assert.notEqual(preTrackingSessionIds[0], firstPiSessionId)

    const capturedBeforePrompt = preTrackingSessionIds.length
    const firstPromptFrom = events.length
    send({ id: "tracked-prompt", type: "prompt", message: "say mock token" })
    await waitFor(
      (event) => event.type === "response" && event.id === "tracked-prompt" && event.success,
      firstPromptFrom,
    )
    await waitFor((event) => event.type === "agent_end", firstPromptFrom)
    assert.ok(preTrackingSessionIds.length >= capturedBeforePrompt + 1)
    assert.equal(preTrackingSessionIds.at(-1), firstPiSessionId)

    const beforeNewSession = preTrackingSessionIds.length
    send({ id: "new", type: "new_session" })
    await waitFor((event) => event.type === "response" && event.id === "new" && event.success)
    await waitCapturedSessionIds(2, beforeNewSession)

    assert.equal(preTrackingSessionIds.length, beforeNewSession + 2)
    const secondBootstrapA = preTrackingSessionIds[beforeNewSession]
    const secondBootstrapB = preTrackingSessionIds[beforeNewSession + 1]
    assert.equal(secondBootstrapA, secondBootstrapB)
    assert.notEqual(secondBootstrapA, preTrackingSessionIds[0])
    assert.notEqual(secondBootstrapA, firstPiSessionId)

    const secondPiSessionId = await getSessionId("state-after-new")
    assert.ok(secondPiSessionId)
    assert.notEqual(secondPiSessionId, firstPiSessionId)
    assert.notEqual(secondBootstrapA, secondPiSessionId)

    const capturedBeforeSecondPrompt = preTrackingSessionIds.length
    const secondPromptFrom = events.length
    send({ id: "tracked-prompt-2", type: "prompt", message: "say mock token again" })
    await waitFor(
      (event) => event.type === "response" && event.id === "tracked-prompt-2" && event.success,
      secondPromptFrom,
    )
    await waitFor((event) => event.type === "agent_end", secondPromptFrom)
    await waitCapturedSessionIds(1, capturedBeforeSecondPrompt)
    assert.equal(preTrackingSessionIds.at(-1), secondPiSessionId)

    return { ok: true, stderr }
  } catch (error) {
    return { ok: false, error, stderr, preTrackingSessionIds }
  } finally {
    preTrackingCaptureMode = false
    child.kill()
    await waitForClose()
  }
}

async function runRpcCancelledNewSession(timeoutMs = 45_000) {
  preTrackingCaptureMode = true
  preTrackingSessionIds = []
  requestCount = 0
  const child = spawn(
    PI_BIN,
    [
      "--no-extensions",
      "--mode",
      "rpc",
      "-e",
      VETO_NEW_SESSION_EXT_PATH,
      "-e",
      EXT_PATH,
      "--provider",
      "commandcode",
      "--model",
      TEST_MODEL,
    ],
    {
      cwd: PROJECT_DIR,
      env,
      stdio: ["pipe", "pipe", "pipe"],
    },
  )

  const waitForClose = rpcChildCloseWaiter(child)
  let buffer = ""
  let stderr = ""
  const events = []
  const waiters = []

  const publish = (event) => {
    events.push(event)
    for (let index = waiters.length - 1; index >= 0; index -= 1) {
      const waiter = waiters[index]
      if (!waiter.predicate(event)) continue
      waiters.splice(index, 1)
      clearTimeout(waiter.timer)
      waiter.resolve(event)
    }
  }

  child.stdout.on("data", (chunk) => {
    buffer += chunk.toString("utf-8")
    const lines = buffer.split("\n")
    buffer = lines.pop() ?? ""
    for (const line of lines) {
      if (!line.trim()) continue
      try {
        publish(JSON.parse(line))
      } catch {
        // Ignore non-JSON output.
      }
    }
  })
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString("utf-8")
  })

  const waitFor = (predicate, fromIndex = 0) =>
    new Promise((resolve, reject) => {
      const existing = events.slice(fromIndex).find(predicate)
      if (existing) {
        resolve(existing)
        return
      }
      const timer = setTimeout(() => {
        const index = waiters.findIndex((waiter) => waiter.timer === timer)
        if (index >= 0) waiters.splice(index, 1)
        reject(new Error(`cancelled-new-session RPC timeout. stderr: ${stderr.slice(-800)}`))
      }, timeoutMs)
      waiters.push({ predicate, resolve, timer })
    })

  const send = (value) => child.stdin.write(`${JSON.stringify(value)}\n`)

  const getSessionId = async (id) => {
    const fromIndex = events.length
    send({ id, type: "get_state" })
    const response = await waitFor(
      (event) => event.type === "response" && event.id === id && event.success,
      fromIndex,
    )
    return response.data?.sessionId
  }

  try {
    const initialSessionId = await getSessionId("cancel-state-initial")
    assert.ok(initialSessionId)

    const firstPromptFrom = events.length
    send({ id: "cancel-prompt-1", type: "prompt", message: "say mock token" })
    await waitFor(
      (event) => event.type === "response" && event.id === "cancel-prompt-1" && event.success,
      firstPromptFrom,
    )
    await waitFor((event) => event.type === "agent_end", firstPromptFrom)
    assert.equal(preTrackingSessionIds.at(-1), initialSessionId)

    const beforeVeto = preTrackingSessionIds.length
    send({ id: "new-vetoed", type: "new_session" })
    const vetoResponse = await waitFor(
      (event) => event.type === "response" && event.id === "new-vetoed" && event.success,
    )
    assert.equal(vetoResponse.data?.cancelled, true)
    assert.equal(preTrackingSessionIds.length, beforeVeto)

    const secondPromptFrom = events.length
    send({ id: "cancel-prompt-2", type: "prompt", message: "say mock token again" })
    await waitFor(
      (event) => event.type === "response" && event.id === "cancel-prompt-2" && event.success,
      secondPromptFrom,
    )
    await waitFor((event) => event.type === "agent_end", secondPromptFrom)
    assert.equal(await getSessionId("cancel-state-after-veto"), initialSessionId)
    assert.equal(preTrackingSessionIds.at(-1), initialSessionId)

    return { ok: true, stderr }
  } catch (error) {
    return { ok: false, error, stderr, preTrackingSessionIds }
  } finally {
    preTrackingCaptureMode = false
    child.kill()
    await waitForClose()
  }
}

async function runRpcCompatCall(timeoutMs = 30_000) {
  const child = spawn(
    PI_BIN,
    [
      "--no-extensions",
      "--mode",
      "rpc",
      "-e",
      EXT_PATH,
      "-e",
      COMPAT_CALLER_EXT_PATH,
      "--provider",
      "commandcode",
      "--model",
      TEST_MODEL,
    ],
    {
      cwd: PROJECT_DIR,
      env,
      stdio: ["pipe", "pipe", "pipe"],
    },
  )

  const waitForClose = rpcChildCloseWaiter(child)
  let buffer = ""
  let stderr = ""

  const notification = new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`compat-call timeout. stderr: ${stderr.slice(-500)}`)),
      timeoutMs,
    )
    child.stdout.on("data", (chunk) => {
      buffer += chunk.toString("utf-8")
      const lines = buffer.split("\n")
      buffer = lines.pop() ?? ""
      for (const line of lines) {
        if (!line.trim()) continue
        let event
        try {
          event = JSON.parse(line)
        } catch {
          continue
        }
        if (
          event.type === "extension_ui_request" &&
          event.method === "notify" &&
          typeof event.message === "string" &&
          event.message.startsWith("compat-call")
        ) {
          clearTimeout(timer)
          resolve(event.message)
        }
      }
    })
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf-8")
    })
  })

  try {
    child.stdin.write(
      `${JSON.stringify({ id: "compat", type: "prompt", message: "/compat-call" })}\n`,
    )
    return { message: await notification, stderr }
  } finally {
    child.kill()
    await waitForClose()
  }
}

async function runRpcOverflowRecovery(timeoutMs = 60_000) {
  const child = spawn(
    PI_BIN,
    [
      "--no-extensions",
      "--mode",
      "rpc",
      "-e",
      EXT_PATH,
      "--provider",
      "commandcode",
      "--model",
      TEST_MODEL,
    ],
    {
      cwd: PROJECT_DIR,
      env,
      stdio: ["pipe", "pipe", "pipe"],
    },
  )

  const waitForClose = rpcChildCloseWaiter(child)
  let buffer = ""
  let stderr = ""
  const events = []
  let firstSettled = false
  let recovered = false

  const result = new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill()
      resolve({ ok: false })
    }, timeoutMs)

    const finish = (ok) => {
      clearTimeout(timer)
      child.kill()
      resolve({ ok })
    }

    child.stdout.on("data", (chunk) => {
      buffer += chunk.toString("utf-8")
      const lines = buffer.split("\n")
      buffer = lines.pop() ?? ""
      for (const line of lines) {
        if (!line.trim()) continue
        let event
        try {
          event = JSON.parse(line)
        } catch {
          continue
        }
        events.push(event)
        if (event.type === "agent_settled" && !firstSettled) {
          firstSettled = true
          child.stdin.write(
            `${JSON.stringify({ id: "overflow-prompt", type: "prompt", message: "trigger overflow recovery" })}\n`,
          )
        }
        if (
          event.type === "compaction_end" &&
          event.reason === "overflow" &&
          event.willRetry === true
        ) {
          recovered = true
        }
        if (recovered && event.type === "agent_settled") finish(true)
      }
    })
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf-8")
    })
    child.stdin.write(
      `${JSON.stringify({ id: "initial-prompt", type: "prompt", message: "initial turn" })}\n`,
    )
  })

  const outcome = await result
  await waitForClose()
  return {
    ...outcome,
    requests: overflowRequestCount,
    sawNormalizedOverflow: events.some(
      (event) =>
        event.type === "message_end" &&
        event.message?.role === "assistant" &&
        typeof event.message.errorMessage === "string" &&
        event.message.errorMessage.startsWith("context_length_exceeded:"),
    ),
    sawCompactionRetry: events.some(
      (event) => event.type === "compaction_end" && event.reason === "overflow" && event.willRetry,
    ),
    stderrHasSecrets: /mock-key|user_secret|api_key/i.test(stderr),
  }
}

try {
  console.log("[pi-local] registration copies catalog costs without applying peak pricing")
  // Load the actual entrypoint through Pi's loader, but capture its raw
  // registerProvider arguments before host normalization can copy metadata.
  // Everything runs in this harness's isolated HOME against its local mock.
  const registrationExtension = join(tempHome, "registration-costs.ts")
  writeFileSync(
    registrationExtension,
    `import assert from "node:assert/strict"
import commandCode from ${JSON.stringify(EXT_PATH)}
import { MODEL_COSTS, ZERO_MODEL_COST } from ${JSON.stringify(resolve(PROJECT_DIR, "src/pricing.ts"))}
import { commandCodeCostRatesAt, isDeepSeekV4Peak } from ${JSON.stringify(resolve(PROJECT_DIR, "src/cost.ts"))}

export default async function (pi) {
  const atMs = Number(process.env.COMMANDCODE_TEST_REGISTRATION_TIME)
  const peakModel = "deepseek/deepseek-v4.1-flash"
  const peak = isDeepSeekV4Peak(atMs)
  const peakRates = MODEL_COSTS[peakModel]
  assert.ok(peakRates.input > 0)
  assert.equal(commandCodeCostRatesAt(peakModel, peakRates, atMs).input,
    peakRates.input * (peak ? 2 : 1))
  assert.ok(MODEL_COSTS["Qwen/Qwen3.7-Flash"].tiers.length > 0)
  assert.equal(MODEL_COSTS["cc-unknown-price-model"], undefined)

  const registrations = []
  const captureApi = new Proxy(pi, {
    get(target, key) {
      if (key === "registerProvider") {
        return (name, config) => registrations.push({ name, config })
      }
      return Reflect.get(target, key)
    },
  })
  const originalNow = Date.now
  Date.now = () => atMs
  try {
    await commandCode(captureApi)
    assert.equal(registrations.length, 1)
    assert.equal(registrations[0].name, "commandcode")
    const models = registrations[0].config.models
    assert.deepEqual(models.map((model) => model.id).sort(),
      ${JSON.stringify(REGISTRATION_COST_MODELS)}.sort())
    for (const model of models) {
      const catalog = MODEL_COSTS[model.id] ?? ZERO_MODEL_COST
      const before = structuredClone(catalog)
      // In particular, DeepSeek must retain base rates even at peak hours.
      assert.deepEqual({ ...model.cost, tiers: model.cost.tiers },
        { ...catalog, tiers: catalog.tiers }, model.id)
      assert.notEqual(model.cost, catalog, model.id + " cost alias")
      if (catalog.tiers) {
        assert.notEqual(model.cost.tiers, catalog.tiers, model.id + " tiers alias")
        for (let i = 0; i < catalog.tiers.length; i++) {
          assert.notEqual(model.cost.tiers[i], catalog.tiers[i], model.id + " tier alias")
          model.cost.tiers[i].input = 999
        }
        model.cost.tiers.push({ ...catalog.tiers[0], inputTokensAbove: 9999999 })
      }
      model.cost.input = 999
      assert.deepEqual(catalog, before, model.id + " catalog mutated by host")
    }
    console.log("[registration-costs] PASS " + (peak ? "peak" : "off-peak"))
  } finally {
    Date.now = originalNow
  }
}
`,
  )
  includeRegistrationCostModels = true
  try {
    for (const [label, timestamp] of [
      ["off-peak", "2026-09-28T05:00:00Z"],
      ["peak", "2026-09-28T06:00:00Z"],
    ]) {
      modelListRequestCount = 0
      requestCount = 0
      const registration = await runPi(
        ["--no-extensions", "-e", registrationExtension, "--list-models", "commandcode"],
        {
          timeoutMs: 20_000,
          env: {
            COMMANDCODE_TEST_REGISTRATION_TIME: String(Date.parse(timestamp)),
            COMMANDCODE_MODELS_CACHE: join(agentDir, `registration-${label}.json`),
          },
        },
      )
      assert.equal(registration.code, 0, registration.stderr)
      assert.doesNotMatch(registration.stderr, /Failed to load extension/)
      assert.ok(
        registration.stdout.includes(`[registration-costs] PASS ${label}`),
        registration.stdout + registration.stderr,
      )
      assert.equal(modelListRequestCount, 1)
      assert.equal(requestCount, 0, "registration must not perform inference")
      console.log(`[pi-local] registration costs ${label} PASS`)
    }
  } finally {
    includeRegistrationCostModels = false
  }

  console.log("[pi-local] first offline start without a cache")
  const onlineModelsUrl = env.COMMANDCODE_MODELS_URL
  env.COMMANDCODE_MODELS_URL = "http://127.0.0.1:1/provider/v1/models"
  const modelsCachePath = join(env.PI_CODING_AGENT_DIR, "commandcode-models.json")
  rmSync(modelsCachePath, { force: true })
  const firstOfflineList = await runPi(
    ["--no-extensions", "-e", EXT_PATH, "--list-models", "commandcode"],
    20_000,
  )
  assert.equal(firstOfflineList.code, 0, firstOfflineList.stderr)
  assert.doesNotMatch(firstOfflineList.stderr, /Failed to load extension/)
  assert.match(
    firstOfflineList.stdout || firstOfflineList.stderr,
    /No models matching|No models available/,
  )
  assert.doesNotMatch(
    firstOfflineList.stderr,
    /\[commandcode\]|no valid cached catalog|until \/commandcode-refresh succeeds/,
  )
  assert.throws(() => accessSync(modelsCachePath, constants.R_OK), /ENOENT|no such file/i)

  // A fresh process re-runs the extension entrypoint, which is the same path /reload uses.
  console.log("[pi-local] recover models after empty offline start")
  env.COMMANDCODE_MODELS_URL = onlineModelsUrl
  modelListRequestCount = 0
  const recoveryList = await runPi(
    ["--no-extensions", "-e", EXT_PATH, "--list-models", "commandcode"],
    20_000,
  )
  assert.equal(recoveryList.code, 0, recoveryList.stderr)
  const recoveryOutput = recoveryList.stdout || recoveryList.stderr
  assert.match(recoveryOutput, /gpt-5\.4/)
  assert.match(recoveryOutput, /cc-second-model/)
  assert.doesNotMatch(recoveryList.stderr, /no valid cached catalog/)
  assert.doesNotMatch(recoveryList.stderr, /Failed to load extension/)
  assert.equal(modelListRequestCount, 1)
  assert.doesNotThrow(() => accessSync(modelsCachePath, constants.R_OK))

  console.log("[pi-local] list models through real extension")
  modelListRequestCount = 0
  const list = await runPi(["--no-extensions", "-e", EXT_PATH, "--list-models"], 20_000)
  assert.equal(list.code, 0, list.stderr)
  const listOutput = list.stdout || list.stderr
  assert.match(listOutput, /commandcode/)
  assert.match(listOutput, /gpt-5\.4/)
  assert.match(listOutput, /cc-second-model/)
  assert.equal(modelListRequestCount, 1)
  assert.doesNotThrow(() => accessSync(modelsCachePath, constants.R_OK))

  console.log("[pi-local] list cached models while model discovery is offline")
  env.COMMANDCODE_MODELS_URL = "http://127.0.0.1:1/provider/v1/models"
  const offlineList = await runPi(
    ["--no-extensions", "-e", EXT_PATH, "--list-models", "commandcode"],
    20_000,
  )
  assert.equal(offlineList.code, 0, offlineList.stderr)
  const offlineListOutput = offlineList.stdout || offlineList.stderr
  assert.match(offlineListOutput, /gpt-5\.4/)
  assert.match(offlineListOutput, /cc-second-model/)
  assert.doesNotMatch(offlineList.stderr, /\[commandcode\]|Using the cached catalog/)

  console.log("[pi-local] use a cached model while model discovery is offline")
  requestCount = 0
  const offlinePrint = await runPi(
    [
      "--no-extensions",
      "-e",
      EXT_PATH,
      "-p",
      "say mock token",
      "--provider",
      "commandcode",
      "--model",
      TEST_MODEL,
    ],
    30_000,
  )
  assert.equal(offlinePrint.code, 0, offlinePrint.stderr)
  assert.match(offlinePrint.stdout, /mock-pi-ok/)
  assert.doesNotMatch(offlinePrint.stderr, /\[commandcode\]|Using the cached catalog/)
  assert.equal(requestCount, 1)
  env.COMMANDCODE_MODELS_URL = onlineModelsUrl

  console.log("[pi-local] discovery timeout through real extension")
  rmSync(modelsCachePath, { force: true })
  modelsDelayMs = 5_000
  env.COMMANDCODE_MODELS_TIMEOUT_MS = "50"
  const timeoutStartedAt = Date.now()
  const timedOutList = await runPi(
    ["--no-extensions", "-e", EXT_PATH, "--list-models", "commandcode"],
    5_000,
  )
  const timeoutElapsedMs = Date.now() - timeoutStartedAt
  assert.equal(timedOutList.code, 0, timedOutList.stderr)
  assert.ok(timeoutElapsedMs < 2_000, `model discovery took ${timeoutElapsedMs}ms`)
  assert.doesNotMatch(timedOutList.stderr, /\[commandcode\]|timed out after 50ms/i)
  modelsDelayMs = 0
  delete env.COMMANDCODE_MODELS_TIMEOUT_MS

  console.log("[pi-local] cached catalog starts without waiting for slow discovery")
  const warmup = await runPi(
    ["--no-extensions", "-e", EXT_PATH, "--list-models", "commandcode"],
    20_000,
  )
  assert.equal(warmup.code, 0, warmup.stderr)
  assert.doesNotThrow(() => accessSync(modelsCachePath, constants.R_OK))
  modelsDelayMs = 5_000
  requestCount = 0
  const cachedStartedAt = Date.now()
  const cachedPrint = await runPi(
    [
      "--no-extensions",
      "-e",
      EXT_PATH,
      "-p",
      "say mock token",
      "--provider",
      "commandcode",
      "--model",
      TEST_MODEL,
    ],
    30_000,
  )
  const cachedElapsedMs = Date.now() - cachedStartedAt
  assert.equal(cachedPrint.code, 0, cachedPrint.stderr)
  assert.match(cachedPrint.stdout, /mock-pi-ok/)
  assert.equal(requestCount, 1)
  assert.ok(cachedElapsedMs < 5_000, `cached start took ${cachedElapsedMs}ms`)
  modelsDelayMs = 0

  console.log("[pi-local] print mode with reasoning and tool schemas")
  requestCount = 0
  const print = await runPi(
    [
      "--no-extensions",
      "-e",
      EXT_PATH,
      "-p",
      "say mock token",
      "--provider",
      "commandcode",
      "--model",
      TEST_MODEL,
      "--thinking",
      "high",
    ],
    30_000,
  )
  assert.equal(print.code, 0, print.stderr)
  assert.match(print.stdout, /mock-pi-ok/)
  assert.equal(requestCount, 1)
  assert.ok(
    typeof lastRequestHeaders.authorization === "string" &&
      lastRequestHeaders.authorization.startsWith("Bearer "),
    "should send a bearer Authorization header",
  )
  assert.equal(lastRequestHeaders["x-cmd-zdr"], "1")
  assert.equal(lastRequestBody?.model, TEST_MODEL)
  assert.equal(lastRequestBody?.reasoning_effort, "high")
  const sentTools = lastRequestBody?.tools
  assert.ok(Array.isArray(sentTools) && sentTools.length > 0)
  const editTool = sentTools.find((tool) => tool.function?.name === "edit")
  assert.equal(editTool?.function?.parameters?.type, "object")
  assert.equal(editTool?.function?.parameters?.properties?.edits?.type, "array")
  assert.equal(editTool?.function?.parameters?.properties?.edits?.items?.type, "object")
  assert.equal(
    editTool?.function?.parameters?.properties?.edits?.items?.properties?.oldText?.type,
    "string",
  )

  const settingsFilePath = join(agentDir, "settings.json")
  const baseSettings = JSON.parse(readFileSync(settingsFilePath, "utf-8"))
  const zdrArgs = [
    "--no-extensions",
    "-e",
    EXT_PATH,
    "-p",
    "say mock token",
    "--provider",
    "commandcode",
    "--model",
    TEST_MODEL,
  ]
  let zdrProject
  try {
    console.log("[pi-local] zero data retention opted in from settings.json")
    writeFileSync(
      settingsFilePath,
      JSON.stringify({ ...baseSettings, commandcode: { enableZDR: true } }),
    )
    requestCount = 0
    lastRequestHeaders = {}
    const settingsZdr = await runPi(zdrArgs, {
      timeoutMs: 30_000,
      env: { CMD_ZDR: undefined, COMMANDCODE_ZDR: undefined },
    })
    assert.equal(settingsZdr.code, 0, settingsZdr.stderr)
    assert.match(settingsZdr.stdout, /mock-pi-ok/)
    assert.equal(lastRequestHeaders["x-cmd-zdr"], "1")

    console.log("[pi-local] zero data retention stays off without an opt-in")
    writeFileSync(
      settingsFilePath,
      JSON.stringify({ ...baseSettings, commandcode: { enableZDR: false } }),
    )
    requestCount = 0
    lastRequestHeaders = {}
    const noZdr = await runPi(zdrArgs, {
      timeoutMs: 30_000,
      env: { CMD_ZDR: undefined, COMMANDCODE_ZDR: undefined },
    })
    assert.equal(noZdr.code, 0, noZdr.stderr)
    assert.match(noZdr.stdout, /mock-pi-ok/)
    assert.equal(lastRequestHeaders["x-cmd-zdr"], undefined)

    console.log(
      "[pi-local] zero data retention follows the agent settings file over a project override",
    )
    zdrProject = mkdtempSync(join(tempHome, "zdr-project-"))
    mkdirSync(join(zdrProject, ".pi"), { recursive: true })
    writeFileSync(
      join(zdrProject, ".pi", "settings.json"),
      JSON.stringify({ commandcode: { enableZDR: false } }),
    )
    writeFileSync(
      settingsFilePath,
      JSON.stringify({
        ...baseSettings,
        defaultProjectTrust: "always",
        commandcode: { enableZDR: true },
      }),
    )
    requestCount = 0
    lastRequestHeaders = {}
    const projectOverride = await runPi(zdrArgs, {
      timeoutMs: 30_000,
      cwd: zdrProject,
      env: { CMD_ZDR: undefined, COMMANDCODE_ZDR: undefined },
    })
    assert.equal(projectOverride.code, 0, projectOverride.stderr)
    assert.match(projectOverride.stdout, /mock-pi-ok/)
    assert.equal(
      lastRequestHeaders["x-cmd-zdr"],
      "1",
      "a trusted project settings override must not turn off the persisted opt-in",
    )

    console.log("[pi-local] /commandcode-zdr changes the next outgoing request")
    writeFileSync(settingsFilePath, JSON.stringify(baseSettings))
    await runRpcZdrCommand()
  } finally {
    if (zdrProject) rmSync(zdrProject, { recursive: true, force: true })
    writeFileSync(settingsFilePath, JSON.stringify(baseSettings))
  }

  console.log("[pi-local] denied Provider API access never retries generate")
  requestCount = 0
  providerUpgradeRequired = true
  const deniedPrint = await runPi(
    [
      "--no-extensions",
      "-e",
      EXT_PATH,
      "-p",
      "say mock token",
      "--provider",
      "commandcode",
      "--model",
      TEST_MODEL,
    ],
    30_000,
  )
  providerUpgradeRequired = false
  assert.match(deniedPrint.stdout + deniedPrint.stderr, /Provider API access is required/)
  assert.doesNotMatch(deniedPrint.stdout, /mock-pi-ok/)
  assert.equal(requestCount, 1)
  assert.equal(lastRequestPath, "/provider/v1/chat/completions")
  assert.equal(generateRequestCount, 0)

  // pi resolves `/login` credentials, `--api-key`, and env keys through the
  // provider's registered auth methods. Stored credentials and `--api-key`
  // only reach the request when the provider keeps an API-key auth method
  // next to OAuth, so every credential source is checked without an env key.
  const authArgs = [
    "--no-extensions",
    "-e",
    EXT_PATH,
    "-p",
    "say mock token",
    "--provider",
    "commandcode",
    "--model",
    TEST_MODEL,
  ]
  console.log("[pi-local] model-specific plan refusal is explained without another request")
  requestCount = 0
  modelNotInPlan = true
  const planDenied = await runPi(authArgs, 30_000)
  modelNotInPlan = false
  assert.match(planDenied.stdout + planDenied.stderr, /current plan \(403 MODEL_NOT_IN_PLAN\)/)
  assert.doesNotMatch(planDenied.stdout + planDenied.stderr, /mock unavailable model|mock-pi-ok/)
  assert.equal(requestCount, 1)
  assert.equal(generateRequestCount, 0)

  const noEnvKey = { COMMAND_CODE_API_KEY: undefined, COMMANDCODE_API_KEY: undefined }
  const authPath = join(agentDir, "auth.json")

  console.log("[pi-local] stored /login OAuth credential is used when no env key exists")
  writeFileSync(
    authPath,
    JSON.stringify({
      commandcode: {
        type: "oauth",
        access: "stored-oauth-token",
        refresh: "stored-oauth-token",
        expires: Date.now() + 24 * 60 * 60 * 1000,
      },
    }),
  )
  requestCount = 0
  lastRequestHeaders = {}
  const oauthPrint = await runPi(authArgs, { env: noEnvKey })
  assert.equal(oauthPrint.code, 0, oauthPrint.stderr)
  assert.match(oauthPrint.stdout, /mock-pi-ok/)
  assert.equal(requestCount, 1)
  assert.equal(lastRequestHeaders.authorization, "Bearer stored-oauth-token")

  console.log("[pi-local] stored /login API key credential is used when no env key exists")
  writeFileSync(
    authPath,
    JSON.stringify({ commandcode: { type: "api_key", key: "stored-api-key" } }),
  )
  requestCount = 0
  lastRequestHeaders = {}
  const apiKeyPrint = await runPi(authArgs, { env: noEnvKey })
  assert.equal(apiKeyPrint.code, 0, apiKeyPrint.stderr)
  assert.match(apiKeyPrint.stdout, /mock-pi-ok/)
  assert.equal(requestCount, 1)
  assert.equal(lastRequestHeaders.authorization, "Bearer stored-api-key")

  console.log("[pi-local] --api-key is used when no env key or stored credential exists")
  rmSync(authPath, { force: true })
  requestCount = 0
  lastRequestHeaders = {}
  const cliKeyPrint = await runPi([...authArgs, "--api-key", "cli-key"], { env: noEnvKey })
  assert.equal(cliKeyPrint.code, 0, cliKeyPrint.stderr)
  assert.match(cliKeyPrint.stdout, /mock-pi-ok/)
  assert.equal(requestCount, 1)
  assert.equal(lastRequestHeaders.authorization, "Bearer cli-key")

  console.log("[pi-local] no credential at all never sends the placeholder")
  requestCount = 0
  lastRequestHeaders = {}
  const noKeyPrint = await runPi(authArgs, { env: noEnvKey })
  assert.notEqual(noKeyPrint.code, 0)
  assert.equal(requestCount, 0, JSON.stringify(lastRequestHeaders))
  assert.doesNotMatch(noKeyPrint.stdout + noKeyPrint.stderr, /\$COMMAND_CODE_API_KEY/)

  console.log("[pi-local] Responses endpoint for a model advertising /responses")
  requestCount = 0
  // Drop the shared models cache so this step performs a live refresh that
  // includes the gated Responses mock model (earlier steps cached the
  // 3-model catalog, where the model is unknown and falls back to completions).
  rmSync(join(agentDir, "commandcode-models.json"), { force: true })
  includeResponsesModel = true
  const responsesPrint = await runPi(
    [
      "--no-extensions",
      "-e",
      EXT_PATH,
      "-p",
      "say mock token",
      "--provider",
      "commandcode",
      "--model",
      RESPONSES_TEST_MODEL,
    ],
    30_000,
  )
  assert.equal(responsesPrint.code, 0, responsesPrint.stderr)
  assert.match(responsesPrint.stdout, /mock-pi-ok/)
  assert.equal(requestCount, 1)
  assert.equal(lastRequestPath, "/provider/v1/responses")
  assert.equal(lastRequestBody?.model, RESPONSES_TEST_MODEL)
  assert.equal(lastRequestBody?.stream, true)
  assert.ok(Array.isArray(lastRequestBody?.input), "Responses request should use the input array")

  console.log("[pi-local] Responses reasoning deltas stream before the item completes")
  requestCount = 0
  let releaseResponsesReasoningGate
  responsesReasoningGate = new Promise((resolve) => {
    releaseResponsesReasoningGate = resolve
  })
  const thinkingDeltas = []
  let sawThinkingEndBeforeGate = false
  let thinkingEndCount = 0
  try {
    const reasoningRpc = await runRpcQuery(
      30_000,
      "say mock token",
      ["--thinking", "high"],
      {},
      {
        model: RESPONSES_TEST_MODEL,
        onEvent: (event) => {
          if (event.type !== "message_update") return
          const assistantEvent = event.assistantMessageEvent
          if (assistantEvent?.type === "thinking_delta") {
            thinkingDeltas.push(assistantEvent.delta)
            if (thinkingDeltas.length === 2) releaseResponsesReasoningGate()
          } else if (assistantEvent?.type === "thinking_end") {
            thinkingEndCount += 1
            if (thinkingDeltas.length < 2) sawThinkingEndBeforeGate = true
          }
        },
      },
    )
    assert.equal(
      reasoningRpc.ok,
      true,
      JSON.stringify(
        {
          stderr: reasoningRpc.stderr,
          stdout: reasoningRpc.stdout,
          events: reasoningRpc.events.slice(-10),
        },
        null,
        2,
      ),
    )
    assert.equal(sawThinkingEndBeforeGate, false)
    assert.deepEqual(thinkingDeltas, ["We", " think"])
    assert.equal(thinkingEndCount, 1)
    const thinkingEnd = reasoningRpc.events.find(
      (event) =>
        event.type === "message_update" && event.assistantMessageEvent?.type === "thinking_end",
    )
    assert.equal(thinkingEnd?.assistantMessageEvent?.content, "We think")
    const finalMessage = [...reasoningRpc.events]
      .reverse()
      .find((event) => event.type === "message_end" && event.message?.role === "assistant")
    const thinkingBlock = finalMessage?.message?.content?.find((block) => block.type === "thinking")
    assert.equal(thinkingBlock?.thinking, "We think")
    assert.equal(
      finalMessage?.message?.content?.some(
        (block) => block.type === "text" && block.text.includes("mock-pi-ok"),
      ),
      true,
    )
    assert.equal(lastRequestPath, "/provider/v1/responses")
    assert.equal(requestCount, 1)
    assert.notEqual(finalMessage?.message?.stopReason, "error")
  } finally {
    releaseResponsesReasoningGate()
    responsesReasoningGate = undefined
  }

  includeResponsesModel = false

  console.log("[pi-local] Claude request through Anthropic Messages endpoint")
  requestCount = 0
  const claudePrint = await runPi(
    [
      "--no-extensions",
      "-e",
      EXT_PATH,
      "-p",
      "say mock token",
      "--provider",
      "commandcode",
      "--model",
      CLAUDE_TEST_MODEL,
      "--thinking",
      "high",
    ],
    30_000,
  )
  assert.equal(claudePrint.code, 0, claudePrint.stderr)
  assert.match(claudePrint.stdout, /mock-pi-ok/)
  assert.equal(requestCount, 1)
  assert.equal(lastRequestBody?.model, CLAUDE_TEST_MODEL)
  assert.equal(lastRequestBody?.thinking?.type, "adaptive")
  assert.deepEqual(lastRequestBody?.output_config, { effort: "high" })
  assert.equal(lastRequestHeaders["x-api-key"], "mock-key")
  assert.equal(lastRequestHeaders["x-cmd-zdr"], "1")

  console.log("[pi-local] runtime commands through real RPC extension lifecycle")
  includeRefreshedModel = false
  const runtimeCommands = await runRpcExtensionCommands()
  assert.ok(runtimeCommands.commandNames.includes("commandcode-refresh"))
  assert.ok(runtimeCommands.commandNames.includes("commandcode-status"))
  assert.ok(runtimeCommands.commandNames.includes("commandcode-zdr"))
  assert.match(runtimeCommands.statusBefore, /source: live/)
  assert.match(runtimeCommands.refreshNotification, /4 models from live/)
  assert.match(runtimeCommands.statusAfter, /model count: 4/)
  assert.doesNotMatch(
    `${runtimeCommands.statusBefore}\n${runtimeCommands.statusAfter}\n${runtimeCommands.stderr}`,
    /mock-key/,
  )

  console.log("[pi-local] RPC prompt through real extension and mock API")
  requestCount = 0
  const rpc = await runRpcQuery()
  assert.equal(
    rpc.ok,
    true,
    JSON.stringify(
      { stderr: rpc.stderr, stdout: rpc.stdout, events: rpc.events.slice(-10) },
      null,
      2,
    ),
  )
  assert.equal(rpc.sawPromptAccepted, true)
  assert.equal(rpc.sawAssistantMessage, true)
  assert.equal(rpc.sawTextDelta, true)
  assert.equal(requestCount, 1)

  console.log("[pi-local] forward image input through the documented provider schema")
  requestCount = 0
  const imageRpc = await runRpcQuery(10_000, "describe image", [], {
    images: [
      {
        type: "image",
        // A decodable 1x1 PNG: pi 0.87+ resizes attachments and omits images
        // it cannot decode, such as a bare PNG signature.
        data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
        mimeType: "image/png",
      },
    ],
  })
  assert.equal(imageRpc.ok, true, imageRpc.stderr)
  assert.equal(requestCount, 1)
  const imageContent = lastRequestBody?.messages?.find(
    (message) => message.role === "user",
  )?.content
  assert.ok(Array.isArray(imageContent), JSON.stringify(lastRequestBody?.messages))
  assert.ok(
    imageContent.some((part) => part.type === "image_url"),
    JSON.stringify(imageContent),
  )

  console.log("[pi-local] early sibling compat calls use bootstrap then tracked session ids")
  const earlyCompat = await runRpcEarlyCompatSibling()
  assert.equal(
    earlyCompat.ok,
    true,
    earlyCompat.error instanceof Error
      ? `${earlyCompat.error.message}\n${earlyCompat.stderr}`
      : JSON.stringify(earlyCompat, null, 2),
  )

  console.log("[pi-local] vetoed new_session keeps the active pi session id")
  const cancelledNew = await runRpcCancelledNewSession()
  assert.equal(
    cancelledNew.ok,
    true,
    cancelledNew.error instanceof Error
      ? `${cancelledNew.error.message}\n${cancelledNew.stderr}`
      : JSON.stringify(cancelledNew, null, 2),
  )

  console.log("[pi-local] sibling extension streams through the pi-ai compat registry")
  requestCount = 0
  const compatCall = await runRpcCompatCall()
  assert.equal(compatCall.message, "compat-call ok: mock-pi-ok", compatCall.stderr)
  assert.equal(requestCount, 1)
  assert.equal(lastRequestBody?.model, TEST_MODEL)
  assert.ok(
    typeof lastRequestHeaders.authorization === "string" &&
      lastRequestHeaders.authorization.startsWith("Bearer "),
    "compat call should send a bearer Authorization header",
  )
  const compatSessionId = lastRequestHeaders["commandcode-session-id"]
  assert.ok(
    compatSessionId,
    `compat registry stream should send CommandCode-Session-Id: ${JSON.stringify(lastRequestHeaders)}`,
  )

  console.log("[pi-local] verify overflow normalization and compaction recovery")
  overflowMode = true
  overflowRequestCount = 0
  overflowSessionIds = []
  const overflowRpc = await runRpcOverflowRecovery()
  assert.equal(overflowRpc.ok, true)
  assert.ok(overflowRpc.requests >= 4)
  assert.equal(overflowRpc.sawCompactionRetry, true, JSON.stringify(overflowRpc))
  assert.equal(overflowRpc.stderrHasSecrets, false)
  assert.ok(
    overflowSessionIds.length >= 4,
    `expected session ids on each overflow request: ${JSON.stringify(overflowSessionIds)}`,
  )
  const overflowSessionIdSet = new Set(overflowSessionIds)
  assert.equal(
    overflowSessionIdSet.size,
    1,
    `overflow recovery should reuse one CommandCode-Session-Id (including compaction summary): ${JSON.stringify(overflowSessionIds)}`,
  )
  assert.ok(overflowSessionIds[0], JSON.stringify(overflowSessionIds))
  overflowMode = false
} finally {
  await new Promise((resolve) => server.close(resolve))
  // Children have closed; retain fresh removal attempts as a filesystem
  // backstop because maxRetries behavior on ENOTEMPTY varies across Node versions.
  let lastCleanupError
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      rmSync(tempHome, { recursive: true, force: true })
      lastCleanupError = undefined
      break
    } catch (error) {
      lastCleanupError = error
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
  }
  if (lastCleanupError) throw lastCleanupError
}
console.log("[pi-local] PASS")
