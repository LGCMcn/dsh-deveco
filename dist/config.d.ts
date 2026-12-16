/** Provider id used in opencode config + auth store. */
export declare const PROVIDER_ID = "deveco";
/**
 * Placeholder apiKey. The real access token is injected per-request via the
 * auth.loader's custom `fetch`. opencode requires *some* apiKey to instantiate
 * the provider, so we use this sentinel and strip it before sending.
 */
export declare const OAUTH_DUMMY_KEY = "opencode-oauth-dummy-key";
export declare const DEVECO_BASE_URL = "https://cn.devecostudio.huawei.com";
/** OpenAI-compatible Chat Completions base. */
export declare const DEVECO_API_BASE = "https://cn.devecostudio.huawei.com/sse/codeGenie/maas/v2";
/** Dynamic model list endpoint (Bearer auth). */
export declare const DEVECO_MODEL_CONFIG_URL = "https://cn.devecostudio.huawei.com/codeGenie/modelConfig";
/**
 * Releases the server-side queue slot a turn holds. DevEco tracks state per
 * (Session-Id, Chat-Id), so a client that never exits leaks a slot per turn.
 */
export declare const DEVECO_EXIT_QUEUE_URL = "https://cn.devecostudio.huawei.com/sse/codeGenie/exitSessionQueue";
/**
 * Vision fallback for text-only models. GLM-5.3 cannot consume images (the
 * upstream request 403s with "Full inference timed out"), so the proxy
 * transparently reroutes a turn whose *new* user message contains an image to
 * this vision-capable model. Override with DEVECO_VISION_MODEL.
 *
 * The previous fallback (Qwen3_VL_235B_A22B_Instruct) now rejects image
 * requests with a 400 content-schema error; the upstream client moved to this
 * model in `c65aa159f`.
 */
export declare const DEVECO_VISION_FALLBACK_MODEL = "Qwen3_5_397B_A17B_w8a8_single";
/**
 * Vision fallback for text-only models. GLM-5.3 cannot consume images, while
 * DeepSeek-V4.1-Flash-1017 advertises text/image/video input, so only the GLM
 * id is listed as text-only. Override the set with
 * DEVECO_TEXT_ONLY_MODELS (comma-separated).
 */
export declare const DEVECO_TEXT_ONLY_MODELS: string[];
/**
 * How long the upstream may stay *silent* before we give up.
 *
 * This is deliberately not a total-duration budget: a long agentic turn can
 * legitimately stream for minutes, and capping the total would kill healthy
 * conversations as soon as their history grew large enough.
 */
export declare const UPSTREAM_IDLE_TIMEOUT_MS = 120000;
/**
 * How long a finished turn waits for DevEco to confirm its server-side queue
 * slot release (exitSessionQueue) before the concurrency slot is handed to the
 * next request. Waiting is the point — the next turn must not start against a
 * slot that is still leased upstream — but a wedged release call must not stall
 * the queue either, so the wait is capped and the retry chain finishes in the
 * background.
 */
export declare const EXIT_QUEUE_GRACE_MS = 3000;
/**
 * How many upstream requests may be in flight at once. DevEco throttles bursts
 * per account, so the default is one at a time and latecomers queue instead of
 * failing. Override with DEVECO_MAX_CONCURRENCY.
 */
export declare const DEVECO_MAX_CONCURRENCY = 1;
/** Resolve the concurrency cap, ignoring a missing or invalid override. */
export declare function maxConcurrency(): number;
/**
 * How many requests may wait for a slot at once. Anything beyond that is
 * refused with HTTP 429 instead of queued: an unbounded queue turns a burst
 * into an ever-growing backlog whose symptom is "the client just hangs",
 * whereas a refusal lets the caller back off and retry. 0 = never queue
 * (a request is refused as soon as no slot is free). Override with
 * DEVECO_MAX_QUEUE.
 */
export declare const DEVECO_MAX_QUEUE = 3;
/** Resolve the queue length cap; a missing or invalid override means default. */
export declare function maxQueue(): number;
/**
 * Seconds to pause before admitting a request that had to queue, giving DevEco
 * a breather between burst-adjacent turns. Only queued requests pay it: one
 * that finds a free slot starts immediately. Override with
 * DEVECO_QUEUE_COOLDOWN_SEC (fractions allowed, e.g. 0.5); 0 switches the pause
 * off.
 */
export declare const DEVECO_QUEUE_COOLDOWN_SEC = 1;
/**
 * Resolve the queued-request cooldown in ms. An explicit 0 disables the pause;
 * a missing or unparseable value falls back to the default.
 */
export declare function queueCooldownMs(): number;
/**
 * Consent for the "improve DevEco tools" telemetry flag, sent as
 * `X-DevEco-Improvement-Enabled` on every inference request. The upstream
 * client treats an account that has not opted in as a refusal; this test flag
 * matches that default and `DEVECO_TOOL_IMPROVEMENT=1` opts in.
 */
export declare function toolImprovementEnabled(): boolean;
/**
 * Limits the DevEco channel declares for the currently listed models. These
 * are per-product caps, lower than the public specs: GLM-5.3 170K/32K,
 * DeepSeek-V4.1-Flash-1017 1,048,576/131,072. GLM-5.1 was removed from the
 * upstream modelConfig on 2026-12-13; its entry stays only so legacy alias
 * requests keep the old clamp and hint.
 */
export declare const DEVECO_GLM_CONTEXT_LIMIT = 170000;
export declare const DEVECO_GLM_OUTPUT_LIMIT = 32000;
export declare const DEVECO_DEEPSEEK_CONTEXT_LIMIT = 1048576;
export declare const DEVECO_DEEPSEEK_OUTPUT_LIMIT = 131072;
export declare const DEVECO_MODEL_LIMITS: Record<string, {
    context: number;
    output: number;
}>;
/**
 * Names shown to clients. DevEco serves Huawei-deployed GLM variants, not the
 * public Zhipu models, so the suffix makes the distinction explicit. The
 * upstream wire protocol still uses the bare ids in `DEVECO_MODEL_LIMITS`;
 * requests are normalized at ingress and the model list is renamed at egress.
 * DeepSeek's exposed id is already the wire id, so it needs no entry.
 */
export declare const DEVECO_EXPOSED_MODEL_IDS: Record<string, string>;
/** Public name for an upstream model id (idempotent for unknown models). */
export declare function exposedModelId(model: string): string;
/** Upstream id for a public model name (idempotent for unknown models). */
export declare function upstreamModelId(model: string): string;
/** The channel's output cap for an upstream model id, if it declares one. */
export declare function channelOutputLimit(model: string): number | undefined;
/**
 * Normalize a client-supplied session/affinity id to the gateway's limit.
 *
 * DevEco rejects a `Session-Id` longer than 32 characters. ZCode sends a
 * canonical 36-character UUID in `x-session-id`, which hit exactly that error;
 * stripping the hyphens yields the same 32-hex value. Short ids are left
 * alone, and anything longer is hashed deterministically so a client that pins
 * a session keeps a stable upstream id.
 */
export declare function normalizeAffinityId(value: string): string;
/**
 * The official CLI sends a 40-hex project id. A proxy does not know the
 * client's workspace id, so derive a stable one from the proxy's working
 * directory; DEVECO_PROJECT_ID can override it.
 */
export declare function defaultProjectId(seed?: string): string;
/** Official session ids look like `ses_<base62>`; keep a client-supplied one,
 * otherwise derive a stable value within the gateway's 32-character limit. */
export declare function upstreamSessionId(value: string): string;
/** Official task ids look like `msg_<base62>`; 30 characters fits the limit. */
export declare function newUpstreamTaskId(): string;
export type ClientLanguage = "cn" | "en";
/** Match the official client contract: `zh*` (and `cn`) map to `cn`, everything
 * else to `en`. Missing/unknown values keep the historical `en`. */
export declare function normalizeClientLanguage(value: string | undefined): ClientLanguage;
/** Header-safe agent name: official clients percent-encode non-ASCII names.
 * Decode first so an already-encoded value is not encoded twice. */
export declare function encodeAgentName(value: string): string;
/** accessToken lifetime in ms (30 min, matching deveco-code). */
export declare const ACCESS_TOKEN_EXPIRES_MS: number;
/** Callback server port candidates. The first free one is used. */
export declare const CALLBACK_PORTS: number[];
/** Huawei app id used by the login page. */
export declare const DEVECO_APP_ID = "1008";
export interface LoginConfig {
    baseUrl: string;
    authUrl: string;
    tempTokenCheckUrl: string;
    jwtTokenCheckUrl: string;
    successRedirectUrl: string;
    failedRedirectUrl: string;
    appId: string;
    defaultPort: number;
    timeout: number;
}
export declare const DEFAULT_CONFIG: LoginConfig;
/**
 * A subset of opencode's ProviderInfo that we inject via the config hook.
 * Matches the shape consumed by packages/opencode/src/config/provider.ts.
 */
export interface ProviderInfo {
    name?: string;
    npm?: string;
    api?: string;
    env?: string[];
    id?: string;
    whitelist?: string[];
    blacklist?: string[];
    options?: Record<string, unknown>;
    models?: Record<string, ModelInfo>;
}
export interface ModelInfo {
    name?: string;
    reasoning?: boolean;
    tool_call?: boolean;
    attachment?: boolean;
    temperature?: boolean;
    limit?: {
        context?: number;
        input?: number;
        output?: number;
    };
    modalities?: {
        input?: string[];
        output?: string[];
    };
    cost?: Record<string, unknown>;
    /** Cloud-declared effort tiers, keyed by tier: opencode turns each into a
     * switcher variant (`Ctrl+T`). Mirrors the upstream plugin's
     * effortVariants(). */
    variants?: Record<string, Record<string, unknown>>;
    /** Request options applied to every call until the user picks a variant —
     * carries the cloud's default effort. Mirrors defaultEffortOption(). */
    options?: Record<string, unknown>;
}
/**
 * Local package version, used as modelConfig's pluginVersion and in the
 * `x-deveco-client` header. Read from package.json so a systemd/standalone
 * launch (where npm_package_version is unset) still reports the real version.
 */
export declare const PLUGIN_VERSION: string;
export declare const DEVECO_DEFAULTS: {
    readonly provider: {
        name: string;
        npm: string;
        api: string;
        env: string[];
        models: {
            "GLM-5.3": {
                name: string;
                reasoning: true;
                tool_call: true;
                limit: {
                    context: number;
                    output: number;
                };
                modalities: {
                    input: string[];
                    output: string[];
                };
                variants: {
                    low: {
                        reasoningEffort: string;
                    };
                    high: {
                        reasoningEffort: string;
                    };
                    max: {
                        reasoningEffort: string;
                    };
                };
                options: {
                    reasoningEffort: string;
                };
            };
            "DeepSeek-V4.1-Flash-1017": {
                name: string;
                reasoning: true;
                tool_call: true;
                limit: {
                    context: number;
                    output: number;
                };
                modalities: {
                    input: string[];
                    output: string[];
                };
                variants: {
                    low: {
                        reasoningEffort: string;
                    };
                    high: {
                        reasoningEffort: string;
                    };
                    max: {
                        reasoningEffort: string;
                    };
                };
                options: {
                    reasoningEffort: string;
                };
            };
            Qwen3_5_397B_A17B_w8a8_single: {
                name: string;
                limit: {
                    context: number;
                    output: number;
                };
                modalities: {
                    input: string[];
                    output: string[];
                };
            };
        };
    };
    readonly taskDefaultModelMap: Record<string, string>;
};
/** Static provider fields reused when building a config from dynamic models. */
export declare const STATIC_PROVIDER_FIELDS: Pick<ProviderInfo, "name" | "npm" | "api" | "env">;
export declare const log: {
    debug(...args: unknown[]): void;
    info(...args: unknown[]): void;
    warn(...args: unknown[]): void;
    error(...args: unknown[]): void;
};
