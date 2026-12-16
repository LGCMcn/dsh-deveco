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
/**
 * Resolve the optional gateway settings. A non-loopback bind is refused unless
 * at least one API key is configured, so a configuration mistake cannot expose
 * an unauthenticated model endpoint to the LAN or the internet.
 */
export declare function resolveOpenAIGatewayConfig(config: OpenAIGatewayConfig | undefined, internalProxyPort: number, env?: NodeJS.ProcessEnv): ResolvedOpenAIGatewayConfig | undefined;
export interface OpenAIGatewayOptions {
    /** Internal DevEco proxy base URL, usually http://127.0.0.1:17128. */
    baseURL: string;
    hostname: string;
    port: number;
    apiKeys?: readonly string[];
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
    private server;
    private actualPort;
    constructor(options: OpenAIGatewayOptions);
    start(): Promise<void>;
    stop(): Promise<void>;
    getPort(): number;
    private isAuthorized;
    private fetchModels;
    private clientAbort;
    private handleModels;
    private handleModel;
    private handleChat;
    private handle;
}
