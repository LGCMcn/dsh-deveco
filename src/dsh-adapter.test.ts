import { describe, expect, it } from "vitest"
import {
  buildRequestBody,
  DevEcoAdapter,
  LlmAdapterError,
  OpenAIStreamTranslator,
  readSseData,
  toOpenAIMessages,
  type DshStreamChunk,
} from "./dsh-adapter.js"

function streamOf(...parts: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const part of parts) controller.enqueue(encoder.encode(part))
      controller.close()
    },
  })
}

function sse(events: string[]): Response {
  return new Response(events.map((event) => `data: ${event}\n\n`).join(""), {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  })
}

describe("DSH message conversion", () => {
  it("maps system, user, assistant, reasoning, tool calls, and tool results", async () => {
    const messages = await toOpenAIMessages({
      system: "base system",
      messages: [
        {
          role: "system",
          content: [{ type: "text", text: "later system" }],
        },
        {
          role: "user",
          content: [{ type: "text", text: "what is the weather?" }],
        },
        {
          role: "assistant",
          content: [
            { type: "reasoning", text: "I should call the tool." },
            { type: "text", text: "Checking." },
            { type: "tool-call", id: "call_1", name: "get_weather", arguments: "{\"city\":\"Paris\"}" },
          ],
        },
        {
          role: "tool",
          content: [{ type: "text", text: "sunny" }],
          toolCallId: "call_1",
          source: { kind: "tool", callId: "call_1" },
        },
      ],
    }, () => undefined)

    expect(messages).toEqual([
      { role: "system", content: "base system" },
      { role: "system", content: "later system" },
      { role: "user", content: "what is the weather?" },
      {
        role: "assistant",
        content: "Checking.",
        reasoning_content: "I should call the tool.",
        tool_calls: [{
          id: "call_1",
          type: "function",
          function: { name: "get_weather", arguments: "{\"city\":\"Paris\"}" },
        }],
      },
      { role: "tool", tool_call_id: "call_1", content: "sunny" },
    ])
  })

  it("builds a streaming request with tools, effort, sampling, and stop", async () => {
    const { body } = await buildRequestBody({
      provider: "deveco",
      model: "GLM-5.3-DevEco",
      reasoningEffort: "high",
      messages: [{ role: "user", content: [{ type: "text", text: "hi" }] }],
      tools: [{ name: "read", description: "Read a file", parameters: { type: "object", properties: {} } }],
      temperature: 0.2,
      maxTokens: 1234.9,
      stop: ["END"],
    }, () => undefined)

    expect(body).toMatchObject({
      model: "GLM-5.3-DevEco",
      stream: true,
      reasoning_effort: "high",
      temperature: 0.2,
      max_tokens: 1234,
      stop: ["END"],
      messages: [{ role: "user", content: "hi" }],
      tools: [{
        type: "function",
        function: { name: "read", description: "Read a file", parameters: { type: "object", properties: {} } },
      }],
    })
  })

  it("represents tool-result images as text placeholders", async () => {
    const messages = await toOpenAIMessages({
      messages: [{
        role: "tool",
        toolCallId: "call_2",
        content: [
          { type: "text", text: "screenshot complete" },
          {
            type: "image",
            attachment: {
              attachmentId: "att_1",
              mediaType: "image/png",
              bytes: 10,
              width: 1,
              height: 1,
            },
          },
        ],
      }],
    }, () => ({
      async readImageRequest() {
        throw new Error("must not be called for tool-role images")
      },
    }))
    expect(messages).toEqual([{
      role: "tool",
      tool_call_id: "call_2",
      content: "screenshot complete\n[tool returned an image: att_1]",
    }])
  })
})

describe("OpenAI stream translator", () => {
  it("emits reasoning, text, tool calls, usage, and a tool-calls finish", () => {
    const translator = new OpenAIStreamTranslator()
    const chunks: DshStreamChunk[] = []
    chunks.push(...translator.pushChunk({
      choices: [{ delta: { reasoning_content: "think ", content: "" } }],
    }))
    chunks.push(...translator.pushChunk({
      choices: [{ delta: { reasoning_content: "hard", content: "Hel" } }],
    }))
    chunks.push(...translator.pushChunk({
      choices: [{
        delta: {
          content: "lo",
          tool_calls: [{
            index: 0,
            id: "call_1",
            type: "function",
            function: { name: "get_weather", arguments: "{\"city\":" },
          }],
        },
      }],
    }))
    chunks.push(...translator.pushChunk({
      choices: [{
        delta: { tool_calls: [{ index: 0, function: { arguments: "\"Paris\"}" } }] },
      }],
    }))
    chunks.push(...translator.pushChunk({
      choices: [{ delta: {}, finish_reason: "tool_calls" }],
      usage: {
        prompt_tokens: 100,
        completion_tokens: 20,
        total_tokens: 120,
        prompt_tokens_details: { cached_tokens: 40 },
        completion_tokens_details: { reasoning_tokens: 7 },
      },
    }))
    chunks.push(...translator.finishChunks())

    expect(chunks).toEqual([
      { type: "block-start", index: 0, blockType: "reasoning" },
      { type: "reasoning-delta", index: 0, text: "think " },
      { type: "reasoning-delta", index: 0, text: "hard" },
      { type: "block-start", index: 1, blockType: "text" },
      { type: "text-delta", index: 1, text: "Hel" },
      { type: "text-delta", index: 1, text: "lo" },
      { type: "block-start", index: 2, blockType: "tool-call" },
      {
        type: "tool-call-delta",
        index: 2,
        id: "call_1",
        name: "get_weather",
        argumentsDelta: "{\"city\":",
      },
      { type: "tool-call-delta", index: 2, id: "call_1", argumentsDelta: "\"Paris\"}" },
      { type: "block-end", index: 0, block: { type: "reasoning", text: "think hard" } },
      { type: "block-end", index: 1, block: { type: "text", text: "Hello" } },
      {
        type: "block-end",
        index: 2,
        block: {
          type: "tool-call",
          id: "call_1",
          name: "get_weather",
          arguments: "{\"city\":\"Paris\"}",
        },
      },
      {
        type: "usage",
        usage: {
          inputTokens: 60,
          outputTokens: 20,
          totalTokens: 120,
          cacheReadTokens: 40,
          reasoningTokens: 7,
        },
      },
      { type: "finish", reason: { kind: "tool-calls" } },
    ])
  })

  it("maps length to max-tokens and accepts a non-streaming message", () => {
    const translator = new OpenAIStreamTranslator()
    const chunks = translator.pushMessage({ content: "partial" })
    translator.setFinishReason("length")
    chunks.push(...translator.finishChunks())
    expect(chunks.at(-1)).toEqual({ type: "finish", reason: { kind: "max-tokens" } })
  })
})

describe("SSE reader", () => {
  it("joins split chunks, CRLF events, and final unterminated events", async () => {
    const body = streamOf("data: {\"a\":", "1}\r\n\r\n: keepalive\r\ndata: {\"b\":2}\n", "\ndata: [DONE]")
    const payloads: string[] = []
    for await (const payload of readSseData(body)) payloads.push(payload)
    expect(payloads).toEqual(["{\"a\":1}", "{\"b\":2}", "[DONE]"])
  })
})

describe("DevEcoAdapter", () => {
  function adapterWith(fetchImpl: typeof fetch, overrides: Partial<ConstructorParameters<typeof DevEcoAdapter>[0]> = {}) {
    return new DevEcoAdapter({
      baseURL: "http://127.0.0.1:17128",
      ensureProxy: () => undefined,
      fetchImpl,
      modelCacheMs: 60_000,
      ...overrides,
    })
  }

  it("lists and resolves model metadata exposed by the proxy", async () => {
    const calls: string[] = []
    const fakeFetch = (async (input: string | URL | Request) => {
      calls.push(String(input))
      return new Response(JSON.stringify({
        object: "list",
        data: [{
          id: "GLM-5.3-DevEco",
          context_length: 170000,
          max_output_tokens: 32000,
          reasoning_efforts: ["low", "high", "max"],
          default_reasoning_effort: "high",
          input_modalities: ["text"],
        }],
      }), { status: 200, headers: { "content-type": "application/json" } })
    }) as typeof fetch

    const adapter = adapterWith(fakeFetch)
    expect(await adapter.listModels("deveco")).toEqual([{
      provider: "deveco",
      id: "GLM-5.3-DevEco",
      name: "GLM-5.3-DevEco",
      inputModalities: ["text"],
    }])
    expect(await adapter.resolveModel("deveco", "GLM-5.3-DevEco")).toEqual({
      provider: "deveco",
      id: "GLM-5.3-DevEco",
      name: "GLM-5.3-DevEco",
      inputModalities: ["text"],
      context: { contextWindow: 170000 },
      defaultMaxTokens: 32000,
      reasoning: {
        efforts: [
          { id: "low", name: "low" },
          { id: "high", name: "high" },
          { id: "max", name: "max" },
        ],
        defaultEffort: "high",
      },
    })
    expect(calls).toEqual(["http://127.0.0.1:17128/v2/models"])
  })

  it("falls back to the static catalog and legacy alias metadata", async () => {
    const failingFetch = (async () => {
      throw new Error("proxy down")
    }) as typeof fetch
    const adapter = adapterWith(failingFetch)
    const models = await adapter.listModels("deveco")
    expect(models.map((model) => model.id)).toContain("GLM-5.3-DevEco")
    expect(models.map((model) => model.id)).toContain("DeepSeek-V4.1-Flash-1017")
    expect(models.map((model) => model.id)).not.toContain("Qwen3_5_397B_A17B_w8a8_single")

    const alias = await adapter.resolveModel("deveco", "GLM-5.1-DevEco")
    expect(alias.context).toEqual({ contextWindow: 170000 })
    expect(alias.inputModalities).toEqual(["text"])
    expect(alias.reasoning?.efforts.map((effort) => effort.id)).toEqual(["low", "high", "max"])
  })

  it("streams DSH chunks from the proxy and sends session affinity", async () => {
    let requestBody: Record<string, unknown> | undefined
    let requestHeaders: Headers | undefined
    const fakeFetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>
      requestHeaders = new Headers(init?.headers)
      return sse([
        JSON.stringify({ choices: [{ delta: { reasoning_content: "step" } }] }),
        JSON.stringify({ choices: [{ delta: { content: "Hello" } }] }),
        JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 3, completion_tokens: 4 } }),
        "[DONE]",
      ])
    }) as typeof fetch

    const adapter = adapterWith(fakeFetch)
    const chunks: DshStreamChunk[] = []
    for await (const chunk of adapter.stream({
      provider: "deveco",
      model: "GLM-5.3-DevEco",
      messages: [{ role: "user", content: [{ type: "text", text: "hi" }] }],
      sessionId: "session-1",
    })) chunks.push(chunk)

    expect(requestHeaders?.get("x-session-id")).toBe("session-1")
    expect(requestHeaders?.get("user-agent")).toMatch(/^dsh-deveco\//)
    expect(requestBody).toMatchObject({
      model: "GLM-5.3-DevEco",
      stream: true,
      messages: [{ role: "user", content: "hi" }],
    })
    expect(chunks).toEqual([
      { type: "block-start", index: 0, blockType: "reasoning" },
      { type: "reasoning-delta", index: 0, text: "step" },
      { type: "block-start", index: 1, blockType: "text" },
      { type: "text-delta", index: 1, text: "Hello" },
      { type: "block-end", index: 0, block: { type: "reasoning", text: "step" } },
      { type: "block-end", index: 1, block: { type: "text", text: "Hello" } },
      { type: "usage", usage: { inputTokens: 3, outputTokens: 4, totalTokens: 7 } },
      { type: "finish", reason: { kind: "stop" } },
    ])
  })

  it("classifies HTTP errors and surfaces the login URL", async () => {
    const fakeFetch = (async () => new Response(JSON.stringify({
      error: { message: "DevEco login required. Visit: https://example.invalid/login", type: "auth_error" },
    }), { status: 401, headers: { "content-type": "application/json" } })) as typeof fetch
    const adapter = adapterWith(fakeFetch)

    let caught: unknown
    try {
      for await (const _chunk of adapter.stream({
        provider: "deveco",
        model: "GLM-5.3-DevEco",
        messages: [{ role: "user", content: [{ type: "text", text: "hi" }] }],
      })) {
        /* consume */
      }
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(LlmAdapterError)
    expect((caught as LlmAdapterError).failure).toMatchObject({
      code: "AUTH",
      status: 401,
    })
    expect((caught as LlmAdapterError).message).toContain("https://example.invalid/login")
  })

  it("does not disguise a real-name gate as an API key failure", async () => {
    const fakeFetch = (async () => new Response(JSON.stringify({
      error: {
        message: "Complete HUAWEI real-name authentication and retry in 30 seconds.",
        type: "invalid_request_error",
      },
    }), { status: 403, headers: { "content-type": "application/json" } })) as typeof fetch
    const adapter = adapterWith(fakeFetch)

    let caught: unknown
    try {
      for await (const _chunk of adapter.stream({
        provider: "deveco",
        model: "GLM-5.3-DevEco",
        messages: [{ role: "user", content: [{ type: "text", text: "hi" }] }],
      })) {
        /* consume */
      }
    } catch (error) {
      caught = error
    }
    expect((caught as LlmAdapterError).failure).toMatchObject({
      code: "INVALID_REQUEST",
      status: 403,
    })
    expect((caught as LlmAdapterError).message).toContain("real-name")
  })

  it("rejects a stream that ends before any completion", async () => {
    const fakeFetch = (async () => sse([])) as typeof fetch
    const adapter = adapterWith(fakeFetch)
    let caught: unknown
    try {
      for await (const _chunk of adapter.stream({
        provider: "deveco",
        model: "GLM-5.3-DevEco",
        messages: [{ role: "user", content: [{ type: "text", text: "hi" }] }],
      })) {
        /* consume */
      }
    } catch (error) {
      caught = error
    }
    expect((caught as LlmAdapterError).failure.code).toBe("STREAM_CLOSED")
  })
})
