import http from "node:http"
import type { AddressInfo } from "node:net"
import { afterEach, describe, expect, it } from "vitest"
import {
  OpenAIGateway,
  resolveOpenAIGatewayConfig,
  type OpenAIGatewayOptions,
} from "./openai-gateway.js"

function listen(server: http.Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject)
    server.listen(0, "127.0.0.1", () => {
      const address = server.address() as AddressInfo
      resolve(address.port)
    })
  })
}

function close(server: http.Server): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()))
}

interface MockUpstream {
  baseURL: string
  server: http.Server
  requests: { headers: http.IncomingHttpHeaders; body: string }[]
}

async function startMockUpstream(): Promise<MockUpstream> {
  const requests: MockUpstream["requests"] = []
  const server = http.createServer((req, res) => {
    let raw = ""
    req.setEncoding("utf8")
    req.on("data", (chunk: string) => { raw += chunk })
    req.on("end", () => {
      requests.push({ headers: req.headers, body: raw })
      if (req.url === "/v2/models") {
        res.writeHead(200, { "content-type": "application/json" })
        res.end(JSON.stringify({
          object: "list",
          data: [
            {
              id: "GLM-5.3-DevEco",
              object: "model",
              context_length: 170000,
              max_output_tokens: 32000,
              reasoning_efforts: ["low", "high", "max"],
            },
            { id: "DeepSeek-V4.1-Flash-1017", object: "model" },
          ],
        }))
        return
      }
      if (req.url === "/v2/chat/completions" && req.method === "POST") {
        res.writeHead(200, { "content-type": "text/event-stream" })
        res.write("data: {\"choices\":[{\"delta\":{\"content\":\"hi\"}}]}\n\n")
        res.write("data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}]}\n\n")
        res.write("data: [DONE]\n\n")
        res.end()
        return
      }
      res.writeHead(404, { "content-type": "application/json" })
      res.end(JSON.stringify({ error: { message: "not found" } }))
    })
  })
  const port = await listen(server)
  return { baseURL: `http://127.0.0.1:${port}`, server, requests }
}

const cleanups: (() => Promise<void>)[] = []

afterEach(async () => {
  while (cleanups.length > 0) {
    const cleanup = cleanups.pop()
    if (cleanup) await cleanup()
  }
})

async function startGateway(
  upstream: MockUpstream,
  overrides: Partial<OpenAIGatewayOptions> = {},
): Promise<OpenAIGateway> {
  const gateway = new OpenAIGateway({
    baseURL: upstream.baseURL,
    hostname: "127.0.0.1",
    port: 0,
    fetchImpl: fetch,
    ...overrides,
  })
  await gateway.start()
  cleanups.push(() => gateway.stop())
  return gateway
}

describe("resolveOpenAIGatewayConfig", () => {
  it("defaults to loopback port 17129 with no required key", () => {
    expect(resolveOpenAIGatewayConfig(undefined, 17128, {})).toEqual({
      hostname: "127.0.0.1",
      port: 17129,
      apiKeys: [],
    })
  })

  it("can be disabled by config or environment", () => {
    expect(resolveOpenAIGatewayConfig({ enabled: false }, 17128, {})).toBeUndefined()
    expect(resolveOpenAIGatewayConfig(undefined, 17128, { DEVECO_OPENAI_API_ENABLED: "false" })).toBeUndefined()
  })

  it("refuses a non-loopback bind without an API key", () => {
    expect(() => resolveOpenAIGatewayConfig({ hostname: "0.0.0.0" }, 17128, {})).toThrow(/not loopback/)
  })

  it("accepts a non-loopback bind when a key is provided", () => {
    expect(resolveOpenAIGatewayConfig(
      { hostname: "0.0.0.0", port: "17129" },
      17128,
      { DEVECO_OPENAI_API_KEYS: "sk-one, sk-two" },
    )).toEqual({
      hostname: "0.0.0.0",
      port: 17129,
      apiKeys: ["sk-one", "sk-two"],
    })
  })

  it("keeps the gateway on a different port from the internal proxy", () => {
    expect(() => resolveOpenAIGatewayConfig({ port: 17128 }, 17128, {})).toThrow(/must differ/)
  })
})

describe("OpenAIGateway", () => {
  it("requires a configured bearer key and exposes models with owned_by", async () => {
    const upstream = await startMockUpstream()
    cleanups.push(() => close(upstream.server))
    const gateway = await startGateway(upstream, { apiKeys: ["sk-test"] })
    const base = `http://127.0.0.1:${gateway.getPort()}`

    const noAuth = await fetch(`${base}/v1/models`)
    expect(noAuth.status).toBe(401)
    expect((await noAuth.json() as { error: { code: string } }).error.code).toBe("invalid_api_key")

    const wrongAuth = await fetch(`${base}/v1/models`, { headers: { authorization: "Bearer wrong" } })
    expect(wrongAuth.status).toBe(401)

    const authorized = await fetch(`${base}/v1/models`, { headers: { authorization: "Bearer sk-test" } })
    expect(authorized.status).toBe(200)
    const payload = await authorized.json() as { object: string; data: { id: string; owned_by: string; object: string }[] }
    expect(payload.object).toBe("list")
    expect(payload.data[0]).toMatchObject({
      id: "GLM-5.3-DevEco",
      object: "model",
      owned_by: "deveco",
    })
  })

  it("answers the health check without a key and returns 404 for unsupported endpoints", async () => {
    const upstream = await startMockUpstream()
    cleanups.push(() => close(upstream.server))
    const gateway = await startGateway(upstream, { apiKeys: ["sk-test"] })
    const base = `http://127.0.0.1:${gateway.getPort()}`

    expect((await fetch(`${base}/healthz`)).status).toBe(200)
    const unsupported = await fetch(`${base}/v1/responses`, {
      method: "POST",
      headers: { authorization: "Bearer sk-test", "content-type": "application/json" },
      body: "{}",
    })
    expect(unsupported.status).toBe(404)
    expect((await unsupported.json() as { error: { message: string } }).error.message).toContain("/v1/chat/completions")
  })

  it("returns one model and a 404 for an unknown model", async () => {
    const upstream = await startMockUpstream()
    cleanups.push(() => close(upstream.server))
    const gateway = await startGateway(upstream)
    const base = `http://127.0.0.1:${gateway.getPort()}`

    const found = await fetch(`${base}/v1/models/GLM-5.3-DevEco`)
    expect(found.status).toBe(200)
    expect((await found.json() as { id: string }).id).toBe("GLM-5.3-DevEco")

    const missing = await fetch(`${base}/v1/models/not-a-model`)
    expect(missing.status).toBe(404)
    expect((await missing.json() as { error: { code: string } }).error.code).toBe("model_not_found")
  })

  it("forwards chat completions and streaming SSE bytes, preserving affinity headers", async () => {
    const upstream = await startMockUpstream()
    cleanups.push(() => close(upstream.server))
    const gateway = await startGateway(upstream)
    const base = `http://127.0.0.1:${gateway.getPort()}`
    const requestBody = {
      model: "GLM-5.3-DevEco",
      stream: true,
      messages: [{ role: "user", content: "hello" }],
    }

    const response = await fetch(`${base}/v1/chat/completions`, {
      method: "POST",
      headers: {
        authorization: "Bearer anything-on-loopback",
        "content-type": "application/json",
        "x-session-id": "session-123",
      },
      body: JSON.stringify(requestBody),
    })
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toContain("text/event-stream")
    expect(response.headers.get("x-accel-buffering")).toBe("no")
    const text = await response.text()
    expect(text).toContain("\"content\":\"hi\"")
    expect(text).toContain("data: [DONE]")

    const forwarded = upstream.requests.find((request) => request.headers["x-session-id"] === "session-123")
    expect(forwarded).toBeDefined()
    expect(JSON.parse(forwarded!.body)).toEqual(requestBody)
  })
})
