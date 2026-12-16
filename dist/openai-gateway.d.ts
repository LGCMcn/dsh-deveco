import type { AdapterLogger } from "./dsh-adapter.js";
export declare function isLoopbackHostname(hostname: string): boolean;
export interface OpenAIGatewayConfig {
    /** Defaults to true; DEVECO_OPENAI_API_ENABLED can override the default. */
    enabled?: boolean;
    /** Bind address for the gateway. Defaults to DEVECO_OPENAI_API_HOST or 127.0.0.1. */
    hostname?: string;
    /** Bind port for the gateway. Defaults to DEVECO_OPENAI_API_PORT or 17129. */
    port?: number | string;
    /** Environment variable holding one API key. Defaults to DEVECO_OPENAI_API_KEY. */
    apiKeyEnv?: string;
    /** Literal API keys. Prefer environment variables on shared machines. */
    apiKeys?: readonly string[];
}
export interface ResolvedOpenAIGatewayConfig {
    hostname: string;
    port: number;
    apiKeys: string[];
}
export interface OpenAIGatewayDesiredConfig {
    enabled: boolean;
    hostname: string;
    port: number;
}
/**
 * Resolve the requested gateway bind settings without validating keys. This is
 * also what management surfaces show before a gateway has successfully started.
 */
export declare function desiredOpenAIGatewayConfig(config: OpenAIGatewayConfig | undefined, env?: NodeJS.ProcessEnv): OpenAIGatewayDesiredConfig;
/**
 * Resolve the optional gateway settings. A non-loopback bind is refused unless
 * at least one API key is configured, so a configuration mistake cannot expose
 * an unauthenticated model endpoint to the LAN or the internet.
 */
export declare function resolveOpenAIGatewayConfig(config: OpenAIGatewayConfig | undefined, internalProxyPort: number, env?: NodeJS.ProcessEnv, options?: {
    credentialKeyConfigured?: boolean;
}): ResolvedOpenAIGatewayConfig | undefined;
export interface OpenAIGatewayOptions {
    /** Internal DevEco proxy base URL, usually http://127.0.0.1:17128. */
    baseURL: string;
    hostname: string;
    port: number;
    apiKeys?: readonly string[];
    /** Per-request dynamic key check, used for keys held by DSH's credential store. */
    verifyApiKey?: (candidate: string) => boolean | Promise<boolean>;
    /** Whether a dynamic key is currently configured; enables auth without restart. */
    hasApiKey?: () => boolean | Promise<boolean>;
    /** Fail closed without a key on non-loopback binds, even if the key is removed later. */
    requireAuth?: boolean;
    ensureProxy?: () => Promise<void> | void;
    fetchImpl?: typeof fetch;
    log?: AdapterLogger;
}
export declare class GatewayHttpError extends Error {
    readonly status: number;
    readonly code: string;
    constructor(status: number, message: string, code: string);
}
export declare class OpenAIGateway {
    private readonly baseURL;
    private readonly hostname;
    private readonly requestedPort;
    private readonly apiKeys;
    private readonly ensureProxy;
    private readonly fetchImpl;
    private readonly log;
    private readonly verifyApiKey;
    private readonly hasApiKey;
    private readonly requireAuth;
    private server;
    private actualPort;
    constructor(options: OpenAIGatewayOptions);
    start(): Promise<void>;
    stop(): Promise<void>;
    getPort(): number;
    getHostname(): string;
    private isAuthorized;
    private fetchModels;
    private clientAbort;
    private handleModels;
    private handleModel;
    private handleChat;
    private handle;
}
