import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import vm from "node:vm"
import { describe, expect, it } from "vitest"

function loadClientPlugin() {
  const source = readFileSync(fileURLToPath(new URL("../client.js", import.meta.url)), "utf8")
  let registration: { id: string; factory: (require: (name: string) => unknown) => unknown } | undefined
  const context = {
    window: {
      __ModuleLoader__: {
        load(value: typeof registration) { registration = value },
      },
      location: { href: "http://127.0.0.1:7705/" },
      open() {},
    },
    document: {
      currentScript: { src: "http://127.0.0.1:7705/plugins/??dsh-deveco/client.js&rev=test" },
      baseURI: "http://127.0.0.1:7705/",
    },
    navigator: { language: "zh-CN" },
    fetch: async () => new Response("{}"),
    URL,
    setTimeout,
    clearTimeout,
    console,
  }
  vm.runInNewContext(source, context)
  expect(registration).toBeDefined()
  expect(registration!.id).toBe("dsh-deveco")
  const React = {
    createElement: (...args: unknown[]) => ({ args }),
    useState: (value: unknown) => [value, () => {}],
    useEffect: () => {},
    useCallback: (fn: unknown) => fn,
  }
  return registration!.factory((name: string) => {
    if (name === "react") return React
    throw new Error(`unexpected module request: ${name}`)
  }) as { inject: string[]; apply(ctx: unknown): void }
}

describe("dsh-deveco client module", () => {
  it("registers the settings section and its icon through DSH slots", () => {
    const plugin = loadClientPlugin()
    expect(plugin.inject).toContain("slots")

    const registrations: { name: string; id?: string; options: Record<string, unknown> }[] = []
    const dictionaries: Record<string, unknown>[] = []
    const ctx = {
      effect(fn: () => unknown) { fn() },
      get(name: string) {
        if (name !== "locale") return undefined
        return {
          register(_ns: string, dicts: Record<string, unknown>) {
            dictionaries.push(dicts)
            return () => {}
          },
          bind() {
            return (key: string) => key
          },
        }
      },
      slots: {
        inject(_name: string, callback: () => unknown) { return callback() },
        register(options: { name: string; id?: string }, component: unknown) {
          expect(component).toBeTypeOf("function")
          registrations.push({ name: options.name, id: options.id, options })
          return () => {}
        },
      },
    }
    plugin.apply(ctx)

    expect(registrations.map((entry) => entry.name)).toEqual([
      "settings.section",
      "settings.section.icon",
      "shell.overlay",
    ])
    expect(registrations[0]?.id).toBe("dsh-deveco")
    expect(registrations[0]?.options.label).toBeTypeOf("function")
    expect(registrations[0]?.options.locale).toBe("dsh-deveco")
    expect(registrations[2]?.id).toBe("dsh-deveco.disclaimer")
    expect(registrations[2]?.options.locale).toBe("dsh-deveco")
    expect(dictionaries[0]).toMatchObject({ zh: expect.any(Object), en: expect.any(Object) })
    // The disclaimer dictionary covers the mandatory first-use dialog.
    expect((dictionaries[0] as { zh: Record<string, string>; en: Record<string, string> }).zh)
      .toMatchObject({
        disclaimerAgree: "同意并启用",
        disclaimerDecline: "不同意并停用插件",
        disclaimerCheckbox: "我已阅读并同意以上免责声明",
      })
    expect((dictionaries[0] as { en: Record<string, string> }).en)
      .toMatchObject({
        disclaimerAgree: "Agree and enable",
        disclaimerDecline: "Decline and disable plugin",
      })
  })
})
