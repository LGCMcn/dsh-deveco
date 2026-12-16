import { describe, expect, it } from "vitest"
import {
  createManagementService,
  type ApiKeyStatus,
  type GatewaySettingsPatch,
  type GatewaySnapshot,
  type ManagementDependencies,
} from "./management.js"

function baseDeps(overrides: Partial<ManagementDependencies> = {}): {
  deps: ManagementDependencies
  saved: GatewaySettingsPatch[]
  keys: string[]
  snapshot: GatewaySnapshot
} {
  const saved: GatewaySettingsPatch[] = []
  const keys: string[] = []
  const snapshot: GatewaySnapshot = {
    enabled: true,
    running: true,
    hostname: "127.0.0.1",
    port: 17129,
    apiKeysConfigured: 0,
    authRequired: false,
    exposeBeyondLoopback: false,
    baseURL: "http://127.0.0.1:17129/v1",
    proxyBaseURL: "http://127.0.0.1:17128",
  }
  const deps: ManagementDependencies = {
    internalProxyPort: 17128,
    internalBaseURL: "http://127.0.0.1:17128",
    currentConfig: {},
    snapshot: async () => ({ ...snapshot, apiKeysConfigured: keys.length }),
    apiKeyStatus: async (): Promise<ApiKeyStatus> => ({ configured: keys.length > 0, writable: true }),
    setApiKey: async (value) => { keys.push(value) },
    removeApiKey: async () => { keys.length = 0 },
    startGatewayIfNeeded: async () => {},
    saveSettings: async (patch) => { saved.push(patch) },
    proxyStatus: async () => ({ logged_in: true, user: "tester", expires_in_ms: 1000 }),
    proxyLogout: async () => ({ logged_in: false }),
    ...overrides,
  }
  return { deps, saved, keys, snapshot }
}

describe("management service", () => {
  it("saves loopback gateway settings and rejects the internal proxy port", async () => {
    const { deps, saved } = baseDeps()
    const service = createManagementService(deps)

    await service.save({ enabled: true, hostname: "127.0.0.1", port: 17130 })
    expect(saved).toEqual([{ enabled: true, hostname: "127.0.0.1", port: 17130 }])

    await expect(service.save({ enabled: true, hostname: "127.0.0.1", port: 17128 })).rejects.toThrow(/differ/)
    await expect(service.save({ enabled: true, hostname: "127.0.0.1", port: "nope" })).rejects.toThrow(/Port/)
  })

  it("refuses a non-loopback bind until an API key is configured", async () => {
    const { deps, saved, keys } = baseDeps()
    const service = createManagementService(deps)

    await expect(service.save({ enabled: true, hostname: "0.0.0.0", port: 17129 })).rejects.toThrow(/API key/)
    expect(saved).toEqual([])

    await service.saveApiKey({ action: "set", value: "sk-secret" })
    expect(keys).toEqual(["sk-secret"])
    await service.save({ enabled: true, hostname: "0.0.0.0", port: 17129 })
    expect(saved).toEqual([{ enabled: true, hostname: "0.0.0.0", port: 17129 }])
  })

  it("clears API keys and reports state without exposing a key value", async () => {
    const { deps, keys } = baseDeps()
    const service = createManagementService(deps)
    await service.saveApiKey({ action: "set", value: "sk-secret" })
    expect(keys).toEqual(["sk-secret"])

    const state = await service.saveApiKey({ action: "clear" })
    expect(keys).toEqual([])
    expect(state.apiKey.configured).toBe(false)
    expect(JSON.stringify(state)).not.toContain("sk-secret")
    await expect(service.saveApiKey({ action: "set", value: "  " })).rejects.toThrow(/empty/)
  })

  it("returns the internal login URL and signs out through the internal proxy", async () => {
    const { deps } = baseDeps()
    const service = createManagementService(deps)
    expect(await service.proxyAction({ action: "login" })).toEqual({
      ok: true,
      loginUrl: "http://127.0.0.1:17128/v2/login",
    })
    expect(await service.proxyAction({ action: "logout" })).toEqual({ ok: true, logged_in: false })
    await expect(service.proxyAction({ action: "nope" })).rejects.toThrow(/Unsupported/)
  })
})
