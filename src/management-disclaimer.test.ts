import { describe, expect, it, vi } from "vitest"
import type http from "node:http"
import {
  registerManagementUi,
  type ManagementContext,
  type ManagementService,
} from "./management.js"
import {
  DISCLAIMER_HASH,
  DISCLAIMER_RECORD_KEY,
  createDisclaimerService,
  type DisclaimerCredentialStore,
} from "./disclaimer.js"

function memoryStore(): DisclaimerCredentialStore & { record: unknown } {
  const holder: { record: unknown; readRecord: DisclaimerCredentialStore["readRecord"]; modifyRecord: DisclaimerCredentialStore["modifyRecord"] } = {
    record: undefined,
    async readRecord(key) {
      return key === DISCLAIMER_RECORD_KEY ? holder.record : undefined
    },
    async modifyRecord(key, mutate) {
      if (key !== DISCLAIMER_RECORD_KEY) return undefined
      holder.record = await mutate(holder.record)
      return holder.record
    },
  }
  return holder
}

function stubManagementService(): ManagementService {
  const state = async () => ({
    settings: {
      enabled: false, running: false, hostname: "127.0.0.1", port: 17129,
      apiKeysConfigured: 0, authRequired: false, exposeBeyondLoopback: false,
      baseURL: "http://127.0.0.1:17129/v1", proxyBaseURL: "http://127.0.0.1:17128",
    },
    apiKey: { configured: false, writable: true },
    proxy: { logged_in: true },
  })
  return {
    state,
    save: async () => {},
    saveApiKey: async () => state(),
    proxyAction: async () => ({ ok: true }),
  }
}

function setup(disclaimer: Parameters<typeof registerManagementUi>[2], admit: () => unknown = () => ({ peer: { principal: { kind: "owner" } } })) {
  let route: { kind: string; path: string; handler: (req: http.IncomingMessage, res: http.ServerResponse) => unknown } | undefined
  const ctx = {
    effect(callback: () => unknown) { callback(); return () => {} },
    get(name: string) {
      if (name === "webServer") return { register(value: typeof route) { route = value; return () => {} } }
      if (name === "connection") return { admit }
      return undefined
    },
    inject(_services: string[], callback: (scoped: unknown) => unknown) { return callback(ctx) },
    connection: undefined,
  } as unknown as ManagementContext
  registerManagementUi(ctx, stubManagementService(), disclaimer)
  if (route === undefined) throw new Error("management route was not registered")

  async function call(method: string, path: string, body?: unknown) {
    const chunks = body === undefined ? [] : [Buffer.from(JSON.stringify(body))]
    const req = {
      method,
      url: `/deveco-admin${path}`,
      headers: {},
      async *[Symbol.asyncIterator]() { for (const chunk of chunks) yield chunk },
    } as unknown as http.IncomingMessage
    let status = 0
    let text = ""
    const res = {
      headersSent: false,
      writableEnded: false,
      writeHead(code: number) { this.headersSent = true; status = code; return this },
      end(chunk?: unknown) { if (chunk !== undefined) text += String(chunk); this.writableEnded = true },
    } as unknown as http.ServerResponse
    await route!.handler(req, res)
    return { status, json: JSON.parse(text || "{}") as Record<string, unknown> }
  }
  return { call }
}

describe("management disclaimer gate", () => {
  it("blocks settings until the owner accepts, and serves the disclaimer before consent", async () => {
    const store = memoryStore()
    const activateRuntime = vi.fn()
    const disclaimer = createDisclaimerService({ getCredentials: () => store, activateRuntime, disablePlugin: () => {} })
    const { call } = setup(disclaimer)

    const state = await call("GET", "/disclaimer")
    expect(state.status).toBe(200)
    expect(state.json.accepted).toBe(false)
    expect(state.json.hash).toBe(DISCLAIMER_HASH)

    const blocked = await call("GET", "/settings")
    expect(blocked.status).toBe(403)
    expect(blocked.json.code).toBe("disclaimer-required")

    const refused = await call("POST", "/disclaimer/accept", {
      locale: "zh", hash: DISCLAIMER_HASH, readToEnd: false, acknowledged: true,
    })
    expect(refused.status).toBe(400)
    expect(store.record).toBeUndefined()
    expect(activateRuntime).not.toHaveBeenCalled()

    const accepted = await call("POST", "/disclaimer/accept", {
      locale: "zh", hash: DISCLAIMER_HASH, readToEnd: true, acknowledged: true,
    })
    expect(accepted.status).toBe(200)
    expect(accepted.json.accepted).toBe(true)
    expect(activateRuntime).toHaveBeenCalledTimes(1)

    const settings = await call("GET", "/settings")
    expect(settings.status).toBe(200)
  })

  it("disables the plugin after a decline without requiring a prior acceptance", async () => {
    vi.useFakeTimers()
    const disablePlugin = vi.fn()
    const disclaimer = createDisclaimerService({ getCredentials: () => memoryStore(), activateRuntime: () => {}, disablePlugin })
    const { call } = setup(disclaimer)

    const declined = await call("POST", "/disclaimer/decline", {})
    expect(declined.status).toBe(200)
    expect(declined.json.disabling).toBe(true)
    expect(disablePlugin).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(100)
    expect(disablePlugin).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  it("rejects non-owner request admission before touching the disclaimer", async () => {
    const disclaimer = createDisclaimerService({ getCredentials: () => memoryStore(), activateRuntime: () => {}, disablePlugin: () => {} })
    const { call } = setup(disclaimer, () => ({ rejection: 401 }))
    const result = await call("GET", "/disclaimer")
    expect(result.status).toBe(401)
  })
})
