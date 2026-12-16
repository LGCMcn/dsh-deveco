// Optional OpenAI-compatible HTTP gateway in front of the loopback DevEco
// proxy. It exposes only the model-list and chat-completions endpoints, not the
// OAuth login/status/logout routes, and can enforce a bearer API key when it is
// bound beyond loopback.
import http from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";
const MAX_BODY_BYTES = 64 * 1024 * 1024;
const DEFAULT_PORT = 17129;
const FORWARD_REQUEST_HEADERS = [
    "x-session-id",
    "x-session-affinity",
    "x-deveco-session",
    "x-deveco-task",
    "x-deveco-project",
    "x-deveco-parent-session",
    "x-deveco-agent",
    "x-opencode-language",
];
const LOOPBACK_HOSTNAMES = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
export function isLoopbackHostname(hostname) {
    return LOOPBACK_HOSTNAMES.has(hostname.trim().toLowerCase());
}
function parseBoolean(value) {
    if (value === undefined)
        return undefined;
    const normalized = value.trim().toLowerCase();
    if (["1", "true", "yes", "on", "enable", "enabled"].includes(normalized))
        return true;
    if (["0", "false", "no", "off", "disable", "disabled"].includes(normalized))
        return false;
    return undefined;
}
function parsePort(value) {
    const port = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
    return typeof port === "number" && Number.isInteger(port) && port > 0 && port <= 65535 ? port : undefined;
}
/**
 * Resolve the requested gateway bind settings without validating keys. This is
 * also what management surfaces show before a gateway has successfully started.
 */
export function desiredOpenAIGatewayConfig(config, env = process.env) {
    const openai = config ?? {};
    return {
        enabled: openai.enabled ?? parseBoolean(env.DEVECO_OPENAI_API_ENABLED) ?? true,
        hostname: (openai.hostname ?? env.DEVECO_OPENAI_API_HOST ?? "127.0.0.1").trim(),
        port: parsePort(openai.port) ?? parsePort(env.DEVECO_OPENAI_API_PORT) ?? DEFAULT_PORT,
    };
}
/**
 * Resolve the optional gateway settings. A non-loopback bind is refused unless
 * at least one API key is configured, so a configuration mistake cannot expose
 * an unauthenticated model endpoint to the LAN or the internet.
 */
export function resolveOpenAIGatewayConfig(config, internalProxyPort, env = process.env, options = {}) {
    const openai = config ?? {};
    const desired = desiredOpenAIGatewayConfig(config, env);
    if (!desired.enabled)
        return undefined;
    const { hostname, port } = desired;
    if (port === internalProxyPort) {
        throw new Error("openaiApi.port must differ from the internal DevEco proxy port");
    }
    const keys = [];
    const addKey = (value) => {
        if (typeof value === "string" && value.trim().length > 0)
            keys.push(value.trim());
    };
    for (const key of openai.apiKeys ?? [])
        addKey(key);
    for (const key of (env.DEVECO_OPENAI_API_KEYS ?? "").split(","))
        addKey(key);
    const keyEnvName = openai.apiKeyEnv?.trim() || "DEVECO_OPENAI_API_KEY";
    addKey(env[keyEnvName]);
    if (!isLoopbackHostname(hostname) && keys.length === 0 && options.credentialKeyConfigured !== true) {
        throw new Error(`openaiApi.hostname "${hostname}" is not loopback; configure ${keyEnvName} (or openaiApi.apiKeys) before exposing the API beyond localhost`);
    }
    return { hostname, port, apiKeys: [...new Set(keys)] };
}
export class GatewayHttpError extends Error {
    status;
    code;
    constructor(status, message, code) {
        super(message);
        this.name = "GatewayHttpError";
        this.status = status;
        this.code = code;
    }
}
function openAIError(message, type = "invalid_request_error", code = null) {
    return { error: { message, type, param: null, code } };
}
function sendJson(res, status, payload, headers = {}) {
    if (res.headersSent) {
        if (!res.writableEnded)
            res.end();
        return;
    }
    const body = Buffer.from(JSON.stringify(payload));
    res.writeHead(status, {
        "content-type": "application/json; charset=utf-8",
        "content-length": String(body.length),
        ...headers,
    });
    res.end(body);
}
function errorMessageOf(payload, fallback) {
    if (payload !== null && typeof payload === "object") {
        const record = payload;
        const error = record.error;
        if (typeof error === "string" && error.length > 0)
            return error;
        if (error !== null && typeof error === "object") {
            const message = error.message;
            if (typeof message === "string" && message.length > 0)
                return message;
        }
        if (typeof record.message === "string" && record.message.length > 0)
            return record.message;
    }
    return fallback;
}
function errorMessage(error) {
    return error instanceof Error ? error.message : String(error);
}
function shortHash(value) {
    return createHash("sha256").update(value).digest();
}
async function readRequestBody(req, limit) {
    const declared = Number(req.headers["content-length"]);
    if (Number.isFinite(declared) && declared > limit) {
        throw new GatewayHttpError(413, "Request body is too large", "request_too_large");
    }
    const chunks = [];
    let total = 0;
    for await (const chunk of req) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buffer.length;
        if (total > limit)
            throw new GatewayHttpError(413, "Request body is too large", "request_too_large");
        chunks.push(buffer);
    }
    return Buffer.concat(chunks);
}
export class OpenAIGateway {
    baseURL;
    hostname;
    requestedPort;
    apiKeys;
    ensureProxy;
    fetchImpl;
    log;
    verifyApiKey;
    hasApiKey;
    requireAuth;
    server = null;
    actualPort = null;
    constructor(options) {
        this.baseURL = options.baseURL.replace(/\/+$/, "");
        this.hostname = options.hostname;
        this.requestedPort = options.port;
        this.apiKeys = [...new Set((options.apiKeys ?? []).map((key) => key.trim()).filter(Boolean))];
        this.ensureProxy = options.ensureProxy;
        this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
        this.log = options.log;
        this.verifyApiKey = options.verifyApiKey;
        this.hasApiKey = options.hasApiKey;
        this.requireAuth = options.requireAuth === true;
    }
    async start() {
        if (this.server)
            return;
        const server = http.createServer((req, res) => {
            void this.handle(req, res).catch((error) => {
                this.log?.warn?.(`deveco OpenAI gateway request failed: ${errorMessage(error)}`);
                if (!res.headersSent) {
                    sendJson(res, 502, openAIError("DevEco gateway could not reach the local proxy.", "api_error", "upstream_error"));
                }
                else if (!res.writableEnded) {
                    res.end();
                }
            });
        });
        await new Promise((resolve, reject) => {
            const onError = (error) => reject(error);
            server.once("error", onError);
            server.listen(this.requestedPort, this.hostname, () => {
                server.off("error", onError);
                server.on("error", (error) => this.log?.warn?.(`deveco OpenAI gateway server error: ${error.message}`));
                resolve();
            });
        });
        this.server = server;
        const address = server.address();
        this.actualPort = typeof address === "object" && address !== null ? address.port : this.requestedPort;
    }
    async stop() {
        const server = this.server;
        if (!server)
            return;
        this.server = null;
        this.actualPort = null;
        await new Promise((resolve) => {
            const force = setTimeout(() => {
                server.closeAllConnections?.();
                resolve();
            }, 5_000);
            server.close(() => {
                clearTimeout(force);
                resolve();
            });
            server.closeIdleConnections?.();
        });
    }
    getPort() {
        return this.actualPort ?? this.requestedPort;
    }
    getHostname() {
        return this.hostname;
    }
    async isAuthorized(req) {
        let dynamicKeyConfigured = false;
        if (this.hasApiKey) {
            try {
                dynamicKeyConfigured = await this.hasApiKey();
            }
            catch {
                dynamicKeyConfigured = false;
            }
        }
        const authRequired = this.requireAuth || this.apiKeys.length > 0 || dynamicKeyConfigured;
        if (!authRequired)
            return true;
        const authorization = req.headers.authorization;
        let candidate = "";
        if (typeof authorization === "string") {
            const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
            if (match)
                candidate = match[1]?.trim() ?? "";
        }
        if (!candidate && typeof req.headers["x-api-key"] === "string")
            candidate = req.headers["x-api-key"].trim();
        if (!candidate)
            return false;
        const digest = shortHash(candidate);
        if (this.apiKeys.some((key) => timingSafeEqual(digest, shortHash(key))))
            return true;
        if (!this.verifyApiKey)
            return false;
        try {
            return (await this.verifyApiKey(candidate)) === true;
        }
        catch {
            return false;
        }
    }
    async fetchModels(signal) {
        await this.ensureProxy?.();
        const response = await this.fetchImpl(`${this.baseURL}/v2/models`, {
            headers: { accept: "application/json" },
            signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
        });
        const text = await response.text();
        let payload = null;
        try {
            payload = text.length > 0 ? JSON.parse(text) : null;
        }
        catch {
            throw new GatewayHttpError(502, "DevEco proxy returned an invalid model list", "upstream_error");
        }
        if (!response.ok) {
            throw new GatewayHttpError(response.status >= 400 ? response.status : 502, errorMessageOf(payload, `DevEco proxy returned HTTP ${response.status}`), "upstream_error");
        }
        const data = payload !== null && typeof payload === "object"
            ? payload.data
            : undefined;
        if (!Array.isArray(data)) {
            throw new GatewayHttpError(502, "DevEco proxy returned an invalid model list", "upstream_error");
        }
        return data
            .filter((entry) => entry !== null && typeof entry === "object")
            .map((entry) => ({
            ...entry,
            object: "model",
            created: typeof entry.created === "number" ? entry.created : 0,
            owned_by: "deveco",
        }));
    }
    clientAbort(res) {
        const controller = new AbortController();
        const onClose = () => {
            if (!res.writableEnded)
                controller.abort();
        };
        res.once("close", onClose);
        return {
            signal: controller.signal,
            dispose: () => res.off("close", onClose),
        };
    }
    async handleModels(res) {
        const abort = this.clientAbort(res);
        try {
            const models = await this.fetchModels(abort.signal);
            sendJson(res, 200, { object: "list", data: models });
        }
        finally {
            abort.dispose();
        }
    }
    async handleModel(res, id) {
        const abort = this.clientAbort(res);
        try {
            const models = await this.fetchModels(abort.signal);
            const model = models.find((entry) => entry.id === id);
            if (!model) {
                sendJson(res, 404, openAIError(`The model '${id}' does not exist`, "invalid_request_error", "model_not_found"));
                return;
            }
            sendJson(res, 200, model);
        }
        finally {
            abort.dispose();
        }
    }
    async handleChat(req, res) {
        const body = await readRequestBody(req, MAX_BODY_BYTES);
        const abort = this.clientAbort(res);
        try {
            const headers = { "content-type": "application/json" };
            for (const name of FORWARD_REQUEST_HEADERS) {
                const value = req.headers[name];
                if (typeof value === "string" && value.length > 0)
                    headers[name] = value;
            }
            await this.ensureProxy?.();
            const upstream = await this.fetchImpl(`${this.baseURL}/v2/chat/completions`, {
                method: "POST",
                headers,
                body: body,
                signal: abort.signal,
            });
            const responseHeaders = {};
            const contentType = upstream.headers.get("content-type") ?? "application/json";
            responseHeaders["content-type"] = contentType;
            const cacheControl = upstream.headers.get("cache-control");
            if (cacheControl)
                responseHeaders["cache-control"] = cacheControl;
            if (contentType.toLowerCase().includes("text/event-stream")) {
                responseHeaders["cache-control"] = "no-cache";
                responseHeaders["x-accel-buffering"] = "no";
            }
            res.writeHead(upstream.status, responseHeaders);
            if (upstream.body) {
                const reader = upstream.body.getReader();
                while (true) {
                    const { done, value } = await reader.read();
                    if (done)
                        break;
                    if (value && value.byteLength > 0 && !res.write(value)) {
                        await new Promise((resolve) => res.once("drain", resolve));
                    }
                    if (res.destroyed) {
                        await reader.cancel().catch(() => undefined);
                        break;
                    }
                }
            }
            res.end();
        }
        catch (error) {
            if (abort.signal.aborted || res.destroyed) {
                if (!res.writableEnded)
                    res.end();
                return;
            }
            throw error;
        }
        finally {
            abort.dispose();
        }
    }
    async handle(req, res) {
        const url = new URL(req.url ?? "/", "http://127.0.0.1");
        const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname;
        if (req.method === "GET" && path === "/healthz") {
            sendJson(res, 200, { status: "ok" });
            return;
        }
        if (!(await this.isAuthorized(req))) {
            sendJson(res, 401, openAIError("Incorrect API key provided.", "invalid_request_error", "invalid_api_key"), { "www-authenticate": "Bearer" });
            return;
        }
        try {
            if (req.method === "GET" && path === "/v1/models") {
                await this.handleModels(res);
                return;
            }
            if (req.method === "GET" && path.startsWith("/v1/models/")) {
                let id;
                try {
                    id = decodeURIComponent(path.slice("/v1/models/".length));
                }
                catch {
                    sendJson(res, 400, openAIError("Invalid model id", "invalid_request_error", "invalid_model_id"));
                    return;
                }
                await this.handleModel(res, id);
                return;
            }
            if (req.method === "POST" && path === "/v1/chat/completions") {
                await this.handleChat(req, res);
                return;
            }
            if (path.startsWith("/v1/")) {
                sendJson(res, 404, openAIError(`Unsupported endpoint ${req.method} ${path}. This gateway supports GET /v1/models and POST /v1/chat/completions.`, "invalid_request_error", "not_found"));
                return;
            }
            sendJson(res, 404, openAIError("Not found", "invalid_request_error", "not_found"));
        }
        catch (error) {
            if (res.destroyed || res.writableEnded)
                return;
            if (error instanceof GatewayHttpError) {
                sendJson(res, error.status, openAIError(error.message, "invalid_request_error", error.code));
                return;
            }
            if (error instanceof Error && error.name === "AbortError")
                return;
            this.log?.warn?.(`deveco OpenAI gateway error: ${errorMessage(error)}`);
            if (!res.headersSent) {
                sendJson(res, 502, openAIError("DevEco gateway could not reach the local proxy.", "api_error", "upstream_error"));
            }
            else {
                res.end();
            }
        }
    }
}
