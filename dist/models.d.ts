import { type ProviderInfo } from "./config.js";
/** Parsed cloud `reasoning_effort` payload: the accepted tiers plus the tier to
 * use when a request names none. The cloud ships JSON text; both the current
 * `{level:[...],default:"..."}` form and the rollout-era plain array are
 * accepted, and a default outside the level list is ignored — the same
 * tolerance as the upstream plugin (deveco-models.ts parseReasoningEfforts). */
export interface ReasoningEfforts {
    levels: string[];
    default?: string;
}
export declare function parseReasoningEfforts(raw: unknown): ReasoningEfforts;
/**
 * Returns the DevEco provider config. Tries the dynamic API first (cached on
 * success), and keeps the last known catalog when a refresh fails. Falls back
 * to the static defaults only when nothing has ever been fetched.
 */
export declare function getDevecoProviderConfig(accessToken: string): Promise<ProviderInfo>;
/** Returns the cached task→model map (defaults until dynamic config is fetched). */
export declare function getTaskDefaultModelMap(): Record<string, string>;
/**
 * Model ids the upstream declares as text-input-only, derived from the cached
 * model config — `input_modalities` is the authoritative answer, so a model the
 * upstream adds (or whose modalities change) is classified correctly without a
 * code change.
 *
 * Returns null when no config is cached (cold start, offline, not logged in),
 * which tells the caller to fall back to its static list. A cached config wins
 * even when it yields an empty set: "no text-only models" is then the
 * upstream's own statement, not a gap to fill in.
 */
/**
 * The effort tiers the cloud declared for a model, or null when it declared
 * none (or nothing is cached). A client speaking the wider OpenAI vocabulary
 * can name a tier the model never advertised; callers snap such a request onto
 * a tier the upstream actually understands.
 */
export declare function reasoningLevelsFromConfig(modelId: string): string[] | null;
export declare function textOnlyModelsFromConfig(): Set<string> | null;
export interface PersistedModels {
    config: ProviderInfo;
    taskMap?: Record<string, string>;
}
/** Persist the fetched catalog so the next start can inject it without waiting
 * for a network round-trip. Best effort: a failure only costs a cold start on
 * the static defaults. */
export declare function persistModels(config: ProviderInfo, taskMap?: Record<string, string>): void;
/** Read the persisted catalog, or null when there is none / it is unreadable. */
export declare function loadPersistedModels(): PersistedModels | null;
/** Reset caches (used when the user re-logs in). */
export declare function resetModelCache(): void;
