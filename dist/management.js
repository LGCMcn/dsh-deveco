// Management API and its optional DSH Web settings page.
//
// Management requests are owner-authenticated through DSH's Connection
// service (the browser session cookie and Host/Origin checks are enforced
// there). Gateway settings are persisted through DSH's config editor; API keys
// live in DSH's credential store and never enter configuration files or API
// responses.
import { isLoopbackHostname } from "./openai-gateway.js";
export const MANAGEMENT_ROUTE_BASE = "/deveco-admin";
export const CREDENTIAL_NAME = "DEVECO_OPENAI_API_KEY";
export const DEFAULT_GATEWAY_PORT = 17129;
const MAX_BODY_BYTES = 32 * 1024;
function asRecord(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value) ? value : {};
}
function stringValue(value) {
    return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}
function portValue(value) {
    const port = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
    return typeof port === "number" && Number.isInteger(port) && port >= 1 && port <= 65535 ? port : undefined;
}
function shapeHostname(hostname) {
    return hostname.includes(":") && !hostname.startsWith("[") ? `[${hostname}]` : hostname;
}
function gatewayBaseURL(hostname, port) {
    const host = hostname === "0.0.0.0" || hostname === "::" ? "<this-machine-ip>" : shapeHostname(hostname);
    return `http://${host}:${port}/v1`;
}
/**
 * Build the UI-callable management service. Host routes delegate here so one
 * implementation serves the browser page and any future owner-scoped caller.
 */
export function createManagementService(deps) {
    const state = async () => {
        const [settings, apiKey, proxy] = await Promise.all([
            deps.snapshot(),
            deps.apiKeyStatus(),
            deps.proxyStatus().catch((error) => ({
                ok: false,
                error: error instanceof Error ? error.message : String(error),
            })),
        ]);
        return { settings, apiKey, proxy };
    };
    return {
        state,
        async save(input) {
            const body = asRecord(input);
            const enabled = typeof body.enabled === "boolean" ? body.enabled : true;
            const hostname = stringValue(body.hostname) ?? "127.0.0.1";
            const port = portValue(body.port);
            if (port === undefined)
                throw new Error("Port must be an integer from 1 through 65535.");
            if (port === deps.internalProxyPort) {
                throw new Error("The API gateway port must differ from the internal DevEco proxy port.");
            }
            const current = await deps.apiKeyStatus();
            if (enabled && !isLoopbackHostname(hostname) && !current.configured) {
                throw new Error("A non-loopback hostname requires an API key. Set the API key before exposing the gateway.");
            }
            await deps.saveSettings({ enabled, hostname, port });
        },
        async saveApiKey(input) {
            const body = asRecord(input);
            const action = stringValue(body.action) ?? "set";
            if (action === "clear") {
                const current = await deps.snapshot();
                if (current.exposeBeyondLoopback) {
                    throw new Error("Switch the bind host to 127.0.0.1 or disable the gateway before clearing the API key.");
                }
                await deps.removeApiKey();
            }
            else if (action === "set") {
                const value = stringValue(body.value);
                if (value === undefined)
                    throw new Error("API key cannot be empty.");
                await deps.setApiKey(value);
            }
            else {
                throw new Error("Unsupported API key action.");
            }
            // A key can make a previously refused non-loopback configuration
            // startable; start it if needed. The running gateway otherwise reads
            // the credential on every request. A start failure (for example a busy
            // port) must not undo or hide the successfully saved credential.
            try {
                await deps.startGatewayIfNeeded();
            }
            catch {
                /* the snapshot carries the gateway error */
            }
            return state();
        },
        async proxyAction(input) {
            const body = asRecord(input);
            const action = stringValue(body.action) ?? "status";
            if (action === "status")
                return { ok: true, ...(await deps.proxyStatus()) };
            if (action === "logout")
                return { ok: true, ...(await deps.proxyLogout()) };
            if (action === "login") {
                return { ok: true, loginUrl: `${deps.internalBaseURL.replace(/\/+$/, "")}/v2/login` };
            }
            throw new Error("Unsupported proxy action.");
        },
    };
}
function sendJson(res, status, payload) {
    if (res.headersSent) {
        if (!res.writableEnded)
            res.end();
        return;
    }
    const body = Buffer.from(JSON.stringify(payload));
    res.writeHead(status, {
        "content-type": "application/json; charset=utf-8",
        "content-length": String(body.length),
        "cache-control": "no-store",
    });
    res.end(body);
}
async function readBody(req) {
    let total = 0;
    const chunks = [];
    for await (const chunk of req) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buffer.length;
        if (total > MAX_BODY_BYTES)
            throw new Error("request body is too large");
        chunks.push(buffer);
    }
    const text = Buffer.concat(chunks).toString("utf8");
    if (text.trim().length === 0)
        return {};
    try {
        return JSON.parse(text);
    }
    catch {
        throw new Error("Request body must be valid JSON.");
    }
}
// -- Owner authentication ----------------------------------------------------
const ownerScopes = new WeakMap();
function ownerConnection(ctx) {
    const scoped = pickConnection(ensureOwnerScope(ctx));
    if (scoped !== undefined)
        return scoped;
    return pickConnection(ctx);
}
function pickConnection(candidate) {
    if (candidate === undefined)
        return undefined;
    try {
        if (candidate.connection !== undefined)
            return candidate.connection;
    }
    catch {
        /* fall through */
    }
    try {
        return candidate.get("connection");
    }
    catch {
        return undefined;
    }
}
function ensureOwnerScope(ctx) {
    if (typeof ctx.inject !== "function")
        return undefined;
    const existing = ownerScopes.get(ctx);
    if (existing !== undefined)
        return existing.child;
    const state = {};
    ownerScopes.set(ctx, state);
    try {
        const accepted = ctx.inject(["connection", "connection.authentication"], (child) => {
            state.child = child;
            return () => {
                if (state.child === child)
                    state.child = undefined;
            };
        });
        if (accepted === false)
            ownerScopes.delete(ctx);
    }
    catch {
        ownerScopes.delete(ctx);
        return undefined;
    }
    return state.child;
}
async function isOwnerRequest(ctx, req) {
    try {
        const connection = ownerConnection(ctx);
        if (connection === undefined || typeof connection.admit !== "function")
            return false;
        const admission = await connection.admit(req);
        if (admission === null || typeof admission !== "object" || "rejection" in admission)
            return false;
        const peer = admission.peer;
        return peer?.principal?.kind === "owner";
    }
    catch {
        return false;
    }
}
/**
 * Register the owner-authenticated management API and the browser settings
 * page. The client half is shipped as `client.js` next to the Host bundle.
 * Disclaimer endpoints stay reachable before consent, because they are how a
 * first-time owner reads and accepts the disclaimer; every other action
 * requires a valid acceptance.
 */
export function registerManagementUi(ctx, service, disclaimer) {
    ensureOwnerScope(ctx);
    const handler = async (req, res) => {
        if (!(await isOwnerRequest(ctx, req))) {
            sendJson(res, 401, { ok: false, error: "DSH owner authentication is required." });
            return;
        }
        try {
            const url = new URL(req.url ?? "/", "http://localhost");
            const path = url.pathname.slice(MANAGEMENT_ROUTE_BASE.length) || "/";
            if (req.method === "GET" && path === "/disclaimer") {
                sendJson(res, 200, { ok: true, ...(await disclaimer.state()) });
                return;
            }
            if (req.method === "POST" && path === "/disclaimer/accept") {
                const body = asRecord(await readBody(req));
                const locale = stringValue(body.locale) === "zh" ? "zh" : "en";
                const state = await disclaimer.accept(locale, {
                    hash: typeof body.hash === "string" ? body.hash : "",
                    readToEnd: body.readToEnd === true,
                    acknowledged: body.acknowledged === true,
                });
                sendJson(res, 200, { ok: true, ...state });
                return;
            }
            if (req.method === "POST" && path === "/disclaimer/decline") {
                sendJson(res, 200, { ok: true, ...(await disclaimer.decline()) });
                return;
            }
            if (!(await disclaimer.state()).accepted) {
                sendJson(res, 403, {
                    ok: false,
                    code: "disclaimer-required",
                    error: "Read and accept the DevEco Code disclaimer before using this plugin.",
                });
                return;
            }
            if (req.method === "GET" && path === "/settings") {
                sendJson(res, 200, { ok: true, ...(await service.state()) });
                return;
            }
            if (req.method === "POST" && path === "/settings") {
                await service.save(await readBody(req));
                sendJson(res, 200, { ok: true, restarting: true });
                return;
            }
            if (req.method === "GET" && path === "/") {
                sendJson(res, 200, { ok: true, ...(await service.state()) });
                return;
            }
            if (req.method === "POST" && path === "/api-key") {
                sendJson(res, 200, { ok: true, ...(await service.saveApiKey(await readBody(req))) });
                return;
            }
            if (req.method === "POST" && path === "/proxy") {
                sendJson(res, 200, await service.proxyAction(await readBody(req)));
                return;
            }
            sendJson(res, 404, { ok: false, error: "Unknown management endpoint." });
        }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            ctx.logger?.warn?.(`deveco management route error: ${message}`);
            sendJson(res, 400, { ok: false, error: message });
        }
    };
    const register = (target) => {
        const webServer = target.get("webServer");
        if (webServer?.register === undefined)
            return;
        target.effect(() => webServer.register({ kind: "prefix", path: MANAGEMENT_ROUTE_BASE, handler }), "deveco.management-ui");
    };
    if (typeof ctx.inject === "function") {
        ctx.inject(["webServer"], register);
    }
    else {
        register(ctx);
    }
}
