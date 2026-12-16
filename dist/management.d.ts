import type { AdapterLogger } from "./dsh-adapter.js";
import type { DisclaimerService } from "./disclaimer.js";
export declare const MANAGEMENT_ROUTE_BASE = "/deveco-admin";
export declare const CREDENTIAL_NAME = "DEVECO_OPENAI_API_KEY";
export declare const DEFAULT_GATEWAY_PORT = 17129;
export interface ManagementContext {
    effect(callback: () => (() => void) | void, label?: string): unknown;
    get(name: string): unknown;
    inject?(services: string[], callback: (ctx: ManagementContext) => (() => void) | void): unknown;
    connection?: unknown;
    logger?: AdapterLogger;
}
export interface GatewaySnapshot {
    enabled: boolean;
    running: boolean;
    hostname: string;
    port: number;
    apiKeysConfigured: number;
    authRequired: boolean;
    exposeBeyondLoopback: boolean;
    baseURL: string;
    proxyBaseURL: string;
    error?: string;
}
export interface ApiKeyStatus {
    configured: boolean;
    writable: boolean;
    source?: string;
}
export interface GatewaySettingsPatch {
    enabled: boolean;
    hostname: string;
    port: number;
}
export interface ManagementState {
    settings: GatewaySnapshot;
    apiKey: ApiKeyStatus;
    proxy: Record<string, unknown>;
}
export interface ManagementDependencies {
    internalProxyPort: number;
    internalBaseURL: string;
    currentConfig: Record<string, unknown>;
    snapshot: () => Promise<GatewaySnapshot>;
    apiKeyStatus: () => Promise<ApiKeyStatus>;
    setApiKey: (value: string) => Promise<void>;
    removeApiKey: () => Promise<void>;
    startGatewayIfNeeded: () => Promise<void>;
    saveSettings: (patch: GatewaySettingsPatch) => Promise<void>;
    proxyStatus: () => Promise<Record<string, unknown>>;
    proxyLogout: () => Promise<Record<string, unknown>>;
    log?: AdapterLogger;
}
export interface ManagementService {
    state: () => Promise<ManagementState>;
    save: (input: unknown) => Promise<void>;
    saveApiKey: (input: unknown) => Promise<ManagementState>;
    proxyAction: (input: unknown) => Promise<Record<string, unknown>>;
}
/**
 * Build the UI-callable management service. Host routes delegate here so one
 * implementation serves the browser page and any future owner-scoped caller.
 */
export declare function createManagementService(deps: ManagementDependencies): ManagementService;
/**
 * Register the owner-authenticated management API and the browser settings
 * page. The client half is shipped as `client.js` next to the Host bundle.
 * Disclaimer endpoints stay reachable before consent, because they are how a
 * first-time owner reads and accepts the disclaimer; every other action
 * requires a valid acceptance.
 */
export declare function registerManagementUi(ctx: ManagementContext, service: ManagementService, disclaimer: DisclaimerService): void;
