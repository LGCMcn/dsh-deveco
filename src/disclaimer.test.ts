import { describe, expect, it, vi } from "vitest"
import {
  DISCLAIMER_HASH,
  DISCLAIMER_RECORD_KEY,
  DISCLAIMER_TEXTS,
  DISCLAIMER_VERSION,
  createDisclaimerService,
  validateDisclaimerRecord,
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

describe("disclaimer service", () => {
  it("starts unaccepted and exposes both language texts with a stable hash", async () => {
    const service = createDisclaimerService({
      getCredentials: () => memoryStore(),
      activateRuntime: () => {},
      disablePlugin: () => {},
    })
    const state = await service.state()
    expect(state.accepted).toBe(false)
    expect(state.version).toBe(DISCLAIMER_VERSION)
    expect(state.hash).toBe(DISCLAIMER_HASH)
    expect(state.texts.zh.sections.length).toBeGreaterThan(3)
    expect(state.texts.en.sections.length).toBe(state.texts.zh.sections.length)
    expect(state.texts.zh.sections.map((s) => s.heading)).toEqual(DISCLAIMER_TEXTS.zh.sections.map((s) => s.heading))
  })

  it("refuses acceptance without reaching the end, ticking the box, and matching the current hash", async () => {
    const store = memoryStore()
    const activateRuntime = vi.fn()
    const service = createDisclaimerService({ getCredentials: () => store, activateRuntime, disablePlugin: () => {} })

    await expect(service.accept("zh", { hash: DISCLAIMER_HASH, readToEnd: false, acknowledged: true })).rejects.toThrow(/Read the disclaimer/)
    await expect(service.accept("zh", { hash: DISCLAIMER_HASH, readToEnd: true, acknowledged: false })).rejects.toThrow(/Read the disclaimer/)
    await expect(service.accept("zh", { hash: "stale", readToEnd: true, acknowledged: true })).rejects.toThrow(/changed/)
    expect(store.record).toBeUndefined()
    expect(activateRuntime).not.toHaveBeenCalled()
  })

  it("stores a grant record without secrets and activates the runtime", async () => {
    const store = memoryStore()
    const activateRuntime = vi.fn()
    const service = createDisclaimerService({
      getCredentials: () => store,
      activateRuntime,
      disablePlugin: () => {},
      now: () => new Date("2026-12-16T12:00:00.000Z"),
    })

    const state = await service.accept("zh", { hash: DISCLAIMER_HASH, readToEnd: true, acknowledged: true })
    expect(state.accepted).toBe(true)
    expect(state.acceptedAt).toBe("2026-12-16T12:00:00.000Z")
    expect(state.locale).toBe("zh")
    expect(activateRuntime).toHaveBeenCalledTimes(1)
    expect(validateDisclaimerRecord(store.record).valid).toBe(true)
    const serialized = JSON.stringify(store.record)
    expect(serialized).toContain(DISCLAIMER_HASH)
    expect(serialized).not.toContain("sk-")
    expect(Object.keys((store.record as { payload: object }).payload).sort()).toEqual(["acceptedAt", "hash", "locale", "version"])
  })

  it("treats old versions and malformed records as not accepted", () => {
    expect(validateDisclaimerRecord(undefined).valid).toBe(false)
    expect(validateDisclaimerRecord({ kind: "grant", payload: { version: 0, hash: DISCLAIMER_HASH, acceptedAt: "x" } }).valid).toBe(false)
    expect(validateDisclaimerRecord({ kind: "grant", payload: { version: DISCLAIMER_VERSION, hash: "nope", acceptedAt: "x" } }).valid).toBe(false)
    expect(validateDisclaimerRecord({ kind: "grant", payload: { version: DISCLAIMER_VERSION, hash: DISCLAIMER_HASH } }).valid).toBe(false)
    expect(validateDisclaimerRecord({ kind: "api-key", payload: { version: DISCLAIMER_VERSION, hash: DISCLAIMER_HASH, acceptedAt: "x" } }).valid).toBe(false)
    expect(validateDisclaimerRecord({ kind: "grant", payload: { version: DISCLAIMER_VERSION, hash: DISCLAIMER_HASH, acceptedAt: "x" } }).valid).toBe(true)
  })

  it("reports a missing credential service honestly and schedules disable on decline", async () => {
    vi.useFakeTimers()
    const noStore = createDisclaimerService({
      getCredentials: () => undefined,
      activateRuntime: () => {},
      disablePlugin: () => {},
    })
    await expect(noStore.accept("en", { hash: DISCLAIMER_HASH, readToEnd: true, acknowledged: true })).rejects.toThrow(/credentials/)

    const disablePlugin = vi.fn()
    const service = createDisclaimerService({ getCredentials: () => memoryStore(), activateRuntime: () => {}, disablePlugin })
    expect(await service.decline()).toEqual({ disabling: true })
    expect(disablePlugin).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(100)
    expect(disablePlugin).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })
})
