// DSH bundle entry: start the DevEco local proxy in-process, register the
// `deveco` provider route on DSH's LLM service, optionally expose the same
// upstream through an OpenAI-compatible /v1 gateway, and register the owner-only
// management API behind the Web settings page.
import { DevEcoAdapter } from "./dsh-adapter.js";
import { PROVIDER_ID } from "./config.js";
import { OpenAIGateway, desiredOpenAIGatewayConfig, isLoopbackHostname, resolveOpenAIGatewayConfig, } from "./openai-gateway.js";
import { CREDENTIAL_NAME, createManagementService, registerManagementUi, } from "./management.js";
import { createDisclaimerService } from "./disclaimer.js";
import { runProxy } from "./proxy.js";
export const name = "deveco";
// Only `llm` is required. Optional services are accessed lazily or through
// scoped `ctx.inject(...)` children, so headless/ACP profiles without web
// services still load the provider.
export const inject = ["llm"];
const DEFAULT_PORT = 17128;
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);
const PLUGIN_BUNDLE_NAME = "dsh-deveco";
function validPort(value) {
    const port = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
    return typeof port === "number" && Number.isInteger(port) && port > 0 && port <= 65535 ? port : undefined;
}
function resolvePort(config) {
    return validPort(config.port) ?? validPort(process.env.DEVECO_PROXY_PORT) ?? DEFAULT_PORT;
}
function resolveHostname(config) {
    const hostname = (config.hostname ?? process.env.DEVECO_PROXY_HOST ?? "127.0.0.1").trim();
    if (!LOOPBACK_HOSTS.has(hostname)) {
        throw new Error("deveco: hostname must be a loopback address (127.0.0.1, localhost, or ::1)");
    }
    return hostname;
}
function proxyURL(hostname, port) {
    return `http://${hostname === "::1" ? "[::1]" : hostname}:${port}`;
}
function displayHost(hostname) {
    return hostname.includes(":") && !hostname.startsWith("[") ? `[${hostname}]` : hostname;
}
function isAddressInUse(error) {
    return typeof error === "object" && error !== null && error.code === "EADDRINUSE";
}
function errorMessage(error) {
    return error instanceof Error ? error.message : String(error);
}
async function isDevecoProxyRunning(baseURL) {
    try {
        const response = await fetch(`${baseURL}/v2/status`, { signal: AbortSignal.timeout(1500) });
        if (!response.ok)
            return false;
        const payload = (await response.json());
        return payload !== null && typeof payload === "object" && "logged_in" in payload;
    }
    catch {
        return false;
    }
}
function gatewayBaseURL(hostname, port) {
    const host = hostname === "0.0.0.0" || hostname === "::" ? "<this-machine-ip>" : displayHost(hostname);
    return `http://${host}:${port}/v1`;
}
/**
 * Cordis entry point. Starts the loopback proxy (reusing an existing
 * opencode-deveco proxy on the same port), registers the `deveco` LLM route,
 * and starts the optional OpenAI-compatible gateway.
 */
export function apply(ctx, rawConfig = {}) {
    const config = rawConfig ?? {};
    const port = resolvePort(config);
    const hostname = resolveHostname(config);
    const baseURL = proxyURL(hostname, port);
    const manageProxy = config.manageProxy !== false;
    // The upstream proxy logs to stdout/stderr at info by default. Keep DSH
    // startup quiet unless the user explicitly asks for proxy logs.
    if (process.env.DEVECO_LOG_LEVEL === undefined)
        process.env.DEVECO_LOG_LEVEL = "warn";
    const credentialRef = String(config.openaiApi?.apiKeyEnv ?? CREDENTIAL_NAME);
    let effectiveConfig = structuredClone(config);
    let gatewayRuntime = {
        instance: null,
        starting: null,
    };
    let proxy = null;
    let starting = null;
    let disposed = false;
    const credentials = () => ctx.get("credentials");
    const environmentKeyConfigured = () => {
        const openai = effectiveConfig.openaiApi;
        if (Array.isArray(openai?.apiKeys) && openai.apiKeys.some((key) => typeof key === "string" && key.trim().length > 0))
            return true;
        const envName = openai?.apiKeyEnv?.trim() || CREDENTIAL_NAME;
        const envValue = process.env[envName];
        if (typeof envValue === "string" && envValue.trim().length > 0)
            return true;
        const listValue = process.env.DEVECO_OPENAI_API_KEYS;
        return typeof listValue === "string" && listValue.split(",").some((key) => key.trim().length > 0);
    };
    const apiKeyStatus = async () => {
        const store = credentials();
        if (store?.describe) {
            try {
                const info = await store.describe(credentialRef);
                if (info.configured)
                    return { configured: true, writable: info.writable, ...(info.source ? { source: info.source } : {}) };
                if (environmentKeyConfigured())
                    return { configured: true, writable: info.writable, source: "environment" };
                return { configured: false, writable: info.writable };
            }
            catch {
                /* fall back to environment-based detection below */
            }
        }
        return { configured: environmentKeyConfigured(), writable: store?.set !== undefined };
    };
    const credentialKeyConfigured = async () => {
        const store = credentials();
        if (store?.resolve) {
            try {
                const hit = await store.resolve(credentialRef);
                if (typeof hit?.value === "string" && hit.value.length > 0)
                    return true;
            }
            catch {
                /* fall through */
            }
        }
        return environmentKeyConfigured();
    };
    const ensureProxy = async () => {
        if (!manageProxy)
            return;
        if (proxy)
            return;
        if (starting)
            return starting;
        starting = (async () => {
            try {
                const started = await runProxy({ port, hostname });
                if (disposed) {
                    await started.stop();
                    return;
                }
                proxy = started;
            }
            catch (error) {
                if (isAddressInUse(error) && await isDevecoProxyRunning(baseURL)) {
                    ctx.logger?.info?.(`deveco: reusing the local DevEco proxy already listening on ${baseURL}`);
                    return;
                }
                throw error;
            }
            finally {
                starting = null;
            }
        })();
        return starting;
    };
    const stopGateway = async () => {
        const running = gatewayRuntime.instance;
        gatewayRuntime.instance = null;
        if (running) {
            try {
                await running.stop();
            }
            catch (error) {
                ctx.logger?.warn?.(`deveco: failed to stop the OpenAI-compatible gateway cleanly: ${errorMessage(error)}`);
            }
        }
    };
    const desired = () => desiredOpenAIGatewayConfig(effectiveConfig.openaiApi);
    const gatewaySnapshot = async () => {
        const wanted = desired();
        const keys = await apiKeyStatus();
        const authRequired = keys.configured || (effectiveConfig.openaiApi?.apiKeys?.some((key) => key.trim().length > 0) ?? false) || !isLoopbackHostname(wanted.hostname);
        return {
            enabled: wanted.enabled,
            running: gatewayRuntime.instance !== null,
            hostname: wanted.hostname,
            port: wanted.port,
            apiKeysConfigured: keys.configured ? 1 : 0,
            authRequired,
            exposeBeyondLoopback: !isLoopbackHostname(wanted.hostname),
            baseURL: gatewayBaseURL(wanted.hostname, wanted.port),
            proxyBaseURL: baseURL,
            ...(gatewayRuntime.lastError !== undefined ? { error: gatewayRuntime.lastError } : {}),
        };
    };
    const resolveRuntimeGatewayConfig = async () => resolveOpenAIGatewayConfig(effectiveConfig.openaiApi, port, process.env, {
        credentialKeyConfigured: await credentialKeyConfigured(),
    });
    const startGatewayIfNeeded = async () => {
        if (disposed)
            return;
        const wanted = desired();
        if (!wanted.enabled) {
            await stopGateway();
            gatewayRuntime.lastError = undefined;
            return;
        }
        let settings;
        try {
            settings = await resolveRuntimeGatewayConfig();
        }
        catch (error) {
            gatewayRuntime.lastError = errorMessage(error);
            await stopGateway();
            throw error;
        }
        if (!settings) {
            await stopGateway();
            return;
        }
        const running = gatewayRuntime.instance;
        if (running && running.getPort() === settings.port && running.getHostname?.() === settings.hostname) {
            gatewayRuntime.lastError = undefined;
            return;
        }
        await stopGateway();
        if (gatewayRuntime.starting)
            return gatewayRuntime.starting;
        gatewayRuntime.starting = (async () => {
            try {
                const instance = new OpenAIGateway({
                    baseURL,
                    hostname: settings.hostname,
                    port: settings.port,
                    apiKeys: settings.apiKeys,
                    ensureProxy,
                    log: ctx.logger,
                    verifyApiKey: async (candidate) => {
                        const store = credentials();
                        if (store?.resolve) {
                            try {
                                const hit = await store.resolve(credentialRef);
                                if (typeof hit?.value === "string" && hit.value.length > 0)
                                    return hit.value === candidate;
                            }
                            catch {
                                /* fall through to static keys */
                            }
                        }
                        return false;
                    },
                    hasApiKey: async () => {
                        const keys = await apiKeyStatus();
                        return keys.configured;
                    },
                    requireAuth: !isLoopbackHostname(settings.hostname),
                });
                await instance.start();
                if (disposed) {
                    await instance.stop();
                    return;
                }
                gatewayRuntime.instance = instance;
                gatewayRuntime.lastError = undefined;
                ctx.logger?.info?.(`deveco: OpenAI-compatible API listening at http://${displayHost(settings.hostname)}:${instance.getPort()}/v1`);
            }
            catch (error) {
                gatewayRuntime.lastError = errorMessage(error);
                throw error;
            }
            finally {
                gatewayRuntime.starting = null;
            }
        })();
        return gatewayRuntime.starting;
    };
    const saveGatewaySettings = async (patch) => {
        const editor = ctx.get("configEditor");
        const entry = ctx.fiber?.entry;
        if (!editor || entry === undefined) {
            throw new Error("This profile does not expose a writable plugin configuration entry.");
        }
        await editor.edit(entry, (current) => ({
            ...current,
            openaiApi: {
                ...(current.openaiApi && typeof current.openaiApi === "object" ? current.openaiApi : {}),
                enabled: patch.enabled,
                hostname: patch.hostname,
                port: patch.port,
            },
        }));
        effectiveConfig = {
            ...effectiveConfig,
            openaiApi: {
                ...(effectiveConfig.openaiApi ?? {}),
                enabled: patch.enabled,
                hostname: patch.hostname,
                port: patch.port,
            },
        };
    };
    const management = createManagementService({
        internalProxyPort: port,
        internalBaseURL: baseURL,
        currentConfig: config,
        snapshot: gatewaySnapshot,
        apiKeyStatus,
        setApiKey: async (value) => {
            const store = credentials();
            if (!store?.set)
                throw new Error("The DSH credential service is not available in this profile.");
            await store.set(credentialRef, value);
        },
        removeApiKey: async () => {
            const store = credentials();
            if (!store?.unset)
                throw new Error("The DSH credential service is not available in this profile.");
            await store.unset(credentialRef);
        },
        startGatewayIfNeeded,
        saveSettings: saveGatewaySettings,
        proxyStatus: async () => {
            const response = await fetch(`${baseURL}/v2/status`, { signal: AbortSignal.timeout(10_000) });
            const payload = (await response.json());
            return payload;
        },
        proxyLogout: async () => {
            const response = await fetch(`${baseURL}/v2/logout`, { signal: AbortSignal.timeout(10_000) });
            if (!response.ok)
                throw new Error(`Logout failed (HTTP ${response.status})`);
            return { logged_in: false };
        },
        log: ctx.logger,
    });
    const adapter = new DevEcoAdapter({
        baseURL,
        ensureProxy,
        getAttachments: () => ctx.get("attachments"),
        log: ctx.logger,
    });
    // First-use disclaimer gate: the proxy, gateway, `deveco` provider route and
    // model catalog stay off until the owner explicitly accepts the current
    // disclaimer text. Accepting activates the runtime without reloading the
    // plugin; declining disables the bundle through DSH's plugin manager.
    let activated = false;
    const activateRuntime = async () => {
        if (disposed || activated)
            return;
        activated = true;
        if (manageProxy) {
            void ensureProxy().catch((error) => {
                ctx.logger?.warn?.(`deveco: could not start the local proxy on ${baseURL}: ${errorMessage(error)}`);
            });
        }
        void startGatewayIfNeeded().catch((error) => {
            ctx.logger?.warn?.(`deveco: OpenAI-compatible API gateway could not start: ${errorMessage(error)}`);
        });
        ctx.llm.registerAdapter([PROVIDER_ID], adapter);
    };
    const disablePlugin = async () => {
        activated = false;
        const manager = ctx.get("pluginManager");
        if (typeof manager?.setBundleEnabled === "function") {
            await manager.setBundleEnabled(PLUGIN_BUNDLE_NAME, false);
            return;
        }
        // No plugin manager (CLI/headless hosts): stop local runtime immediately
        // and leave the bundle selected so the disclaimer reappears next launch.
        await stopGateway();
        const running = proxy;
        proxy = null;
        if (running) {
            try {
                await running.stop();
            }
            catch (error) {
                ctx.logger?.warn?.(`deveco: failed to stop the local proxy cleanly: ${errorMessage(error)}`);
            }
        }
    };
    const disclaimer = createDisclaimerService({
        getCredentials: () => credentials(),
        activateRuntime,
        disablePlugin,
    });
    ctx.effect(() => {
        void disclaimer.state().then((state) => {
            if (state.accepted)
                activateRuntime();
        }).catch((error) => {
            ctx.logger?.warn?.(`deveco: could not read disclaimer consent: ${errorMessage(error)}`);
        });
        return async () => {
            disposed = true;
            activated = false;
            await stopGateway();
            const running = proxy;
            proxy = null;
            if (running) {
                try {
                    await running.stop();
                }
                catch (error) {
                    ctx.logger?.warn?.(`deveco: failed to stop the local proxy cleanly: ${errorMessage(error)}`);
                }
            }
        };
    }, "deveco.runtime");
    // Optional UI: register only when the web carrier and owner connection are
    // present. The plugin's required inject list still contains only `llm`, so
    // headless/ACP compositions keep working without any web services.
    ctx.inject?.(["webServer", "connection"], (scoped) => registerManagementUi(scoped, management, disclaimer));
}
// Re-export the pure settings forms so unit tests and downstream tooling can
// inspect the same behavior without booting a DSH profile.
export { desiredOpenAIGatewayConfig };
