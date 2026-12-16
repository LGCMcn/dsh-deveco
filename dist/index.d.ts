import { type AdapterLogger } from "./dsh-adapter.js";
import { desiredOpenAIGatewayConfig, type OpenAIGatewayConfig } from "./openai-gateway.js";
import { type ManagementContext } from "./management.js";
export declare const name = "deveco";
export declare const inject: string[];
export interface DevecoConfig {
    /** Loopback port of the built-in DevEco proxy. Defaults to DEVECO_PROXY_PORT or 17128. */
    port?: number | string;
    /** Loopback hostname; only 127.0.0.1, localhost and ::1 are accepted. */
    hostname?: string;
    /** Set false to use an already-running proxy without starting or stopping one. */
    manageProxy?: boolean;
    /** Optional OpenAI-compatible API gateway in front of the loopback proxy. */
    openaiApi?: OpenAIGatewayConfig;
}
interface DevecoContext extends ManagementContext {
    llm: {
        registerAdapter(providers: string[], adapter: unknown): unknown;
    };
    effect(callback: () => (() => void | Promise<void>) | void, label?: string): unknown;
    get(name: string): unknown;
    inject?(services: string[], callback: (ctx: DevecoContext) => (() => void) | void): unknown;
    connection?: unknown;
    logger?: AdapterLogger;
}
/**
 * Cordis entry point. Starts the loopback proxy (reusing an existing
 * opencode-deveco proxy on the same port), registers the `deveco` LLM route,
 * and starts the optional OpenAI-compatible gateway.
 */
export declare function apply(ctx: DevecoContext, rawConfig?: DevecoConfig): void;
export { desiredOpenAIGatewayConfig };
