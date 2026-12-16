/** Whether the process was started with a proxy configured. */
export declare function envProxyConfigured(): boolean;
/**
 * Drop-in replacement for the global fetch. With a proxy configured it uses
 * undici's EnvHttpProxyAgent, which also applies NO_PROXY; otherwise the
 * global fetch is used unchanged.
 */
export declare function envFetch(input: string | URL | Request, init?: RequestInit): Promise<Response>;
