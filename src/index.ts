// DSH bundle entry: start the DevEco local proxy in-process, register the
// `deveco` provider route on DSH's LLM service, and optionally expose the
// same upstream through an OpenAI-compatible /v1 gateway.

import { DevEcoAdapter, type AdapterLogger, type DshImageAttachmentRef } from "./dsh-adapter.js"
import { PROVIDER_ID } from "./config.js"
import {
  OpenAIGateway,
  resolveOpenAIGatewayConfig,
  type OpenAIGatewayConfig,
} from "./openai-gateway.js"
import { runProxy, type DevEcoProxy } from "./proxy.js"

export const name = "deveco"
export const inject = ["llm"]

const DEFAULT_PORT = 17128
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"])

export interface DevecoConfig {
  /** Loopback port of the built-in DevEco proxy. Defaults to DEVECO_PROXY_PORT or 17128. */
  port?: number | string
  /** Loopback hostname; only 127.0.0.1, localhost and ::1 are accepted. */
  hostname?: string
  /** Set false to use an already-running proxy without starting or stopping one. */
  manageProxy?: boolean
  /** Optional OpenAI-compatible API gateway in front of the loopback proxy. */
  openaiApi?: OpenAIGatewayConfig
}

interface AttachmentsLike {
  readImageRequest(
    ref: DshImageAttachmentRef,
    target: { width: number; height: number; maxBytes: number },
    signal?: AbortSignal,
  ): Promise<{ data: Uint8Array; mediaType: string }>
}

interface DevecoContext {
  llm: { registerAdapter(providers: string[], adapter: unknown): unknown }
  effect(callback: () => (() => void | Promise<void>) | void, label?: string): unknown
  get(name: string): unknown
  logger?: AdapterLogger
}

function validPort(value: unknown): number | undefined {
  const port = typeof value === "string" && value.trim() !== "" ? Number(value) : value
  return typeof port === "number" && Number.isInteger(port) && port > 0 && port <= 65535 ? port : undefined
}

function resolvePort(config: DevecoConfig): number {
  return validPort(config.port) ?? validPort(process.env.DEVECO_PROXY_PORT) ?? DEFAULT_PORT
}

function resolveHostname(config: DevecoConfig): string {
  const hostname = (config.hostname ?? process.env.DEVECO_PROXY_HOST ?? "127.0.0.1").trim()
  if (!LOOPBACK_HOSTS.has(hostname)) {
    throw new Error("deveco: hostname must be a loopback address (127.0.0.1, localhost, or ::1)")
  }
  return hostname
}

function proxyURL(hostname: string, port: number): string {
  return `http://${hostname === "::1" ? "[::1]" : hostname}:${port}`
}

function displayHost(hostname: string): string {
  return hostname.includes(":") && !hostname.startsWith("[") ? `[${hostname}]` : hostname
}

function isAddressInUse(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "EADDRINUSE"
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function isDevecoProxyRunning(baseURL: string): Promise<boolean> {
  try {
    const response = await fetch(`${baseURL}/v2/status`, { signal: AbortSignal.timeout(1500) })
    if (!response.ok) return false
    const payload = (await response.json()) as { logged_in?: unknown } | null
    return payload !== null && typeof payload === "object" && "logged_in" in payload
  } catch {
    return false
  }
}

/**
 * Cordis entry point. Starts the loopback proxy (reusing an existing
 * opencode-deveco proxy on the same port), registers the `deveco` LLM route,
 * and starts the optional OpenAI-compatible gateway on localhost.
 */
export function apply(ctx: DevecoContext, rawConfig: DevecoConfig = {}): void {
  const config = rawConfig ?? {}
  const port = resolvePort(config)
  const hostname = resolveHostname(config)
  const baseURL = proxyURL(hostname, port)
  const manageProxy = config.manageProxy !== false

  // The upstream proxy logs to stdout/stderr at info by default. Keep DSH
  // startup quiet unless the user explicitly asks for proxy logs.
  if (process.env.DEVECO_LOG_LEVEL === undefined) process.env.DEVECO_LOG_LEVEL = "warn"

  let gatewaySettings: ReturnType<typeof resolveOpenAIGatewayConfig>
  try {
    gatewaySettings = resolveOpenAIGatewayConfig(config.openaiApi, port)
  } catch (error) {
    ctx.logger?.error?.(`deveco: OpenAI-compatible API gateway disabled: ${errorMessage(error)}`)
  }

  let proxy: DevEcoProxy | null = null
  let starting: Promise<void> | null = null
  let gateway: OpenAIGateway | null = null
  let gatewayStarting: Promise<void> | null = null
  let disposed = false

  const ensureProxy = async (): Promise<void> => {
    if (!manageProxy) return
    if (proxy) return
    if (starting) return starting
    starting = (async () => {
      try {
        const started = await runProxy({ port, hostname })
        if (disposed) {
          await started.stop()
          return
        }
        proxy = started
      } catch (error) {
        if (isAddressInUse(error) && await isDevecoProxyRunning(baseURL)) {
          ctx.logger?.info?.(`deveco: reusing the local DevEco proxy already listening on ${baseURL}`)
          return
        }
        throw error
      } finally {
        starting = null
      }
    })()
    return starting
  }

  const ensureGateway = async (): Promise<void> => {
    if (!gatewaySettings || gateway || disposed) return
    if (gatewayStarting) return gatewayStarting
    gatewayStarting = (async () => {
      try {
        const started = new OpenAIGateway({
          baseURL,
          hostname: gatewaySettings.hostname,
          port: gatewaySettings.port,
          apiKeys: gatewaySettings.apiKeys,
          ensureProxy,
          log: ctx.logger,
        })
        await started.start()
        if (disposed) {
          await started.stop()
          return
        }
        gateway = started
        ctx.logger?.info?.(
          `deveco: OpenAI-compatible API listening at http://${displayHost(gatewaySettings.hostname)}:${started.getPort()}/v1`,
        )
      } finally {
        gatewayStarting = null
      }
    })()
    return gatewayStarting
  }

  const adapter = new DevEcoAdapter({
    baseURL,
    ensureProxy,
    getAttachments: () => ctx.get("attachments") as AttachmentsLike | undefined,
    log: ctx.logger,
  })

  ctx.effect(() => {
    if (manageProxy) {
      void ensureProxy().catch((error: unknown) => {
        ctx.logger?.warn?.(`deveco: could not start the local proxy on ${baseURL}: ${errorMessage(error)}`)
      })
    }
    if (gatewaySettings) {
      void ensureGateway().catch((error: unknown) => {
        ctx.logger?.warn?.(`deveco: OpenAI-compatible API gateway could not start: ${errorMessage(error)}`)
      })
    }
    return async () => {
      disposed = true
      const runningGateway = gateway
      gateway = null
      if (runningGateway) {
        try {
          await runningGateway.stop()
        } catch (error) {
          ctx.logger?.warn?.(`deveco: failed to stop the OpenAI-compatible gateway cleanly: ${errorMessage(error)}`)
        }
      }
      const running = proxy
      proxy = null
      if (running) {
        try {
          await running.stop()
        } catch (error) {
          ctx.logger?.warn?.(`deveco: failed to stop the local proxy cleanly: ${errorMessage(error)}`)
        }
      }
    }
  }, "deveco.runtime")

  ctx.llm.registerAdapter([PROVIDER_ID], adapter)
}
