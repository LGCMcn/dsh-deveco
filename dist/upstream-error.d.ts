type JsonObject = Record<string, unknown>;
export type UpstreamErrorKind = "credit" | "model" | "queue";
export interface ClassifiedUpstreamError {
    kind: UpstreamErrorKind;
    /** Anthropic-compatible error type. */
    type: "invalid_request_error" | "rate_limit_error";
    /** Stable OpenAI-style code. */
    code: "insufficient_credit" | "model_not_found" | "rate_limit_exceeded";
    message: string;
}
/** Classify a parsed gateway body, direct error object, or raw JSON string. */
export declare function classifyUpstreamError(payload: unknown): ClassifiedUpstreamError | null;
/** Rewrite a parsed payload into the standard client-facing error shape. */
export declare function normalizeUpstreamErrorPayload(payload: unknown): JsonObject | null;
/** Rewrite one SSE `data:` line carrying a classifiable gateway error. */
export declare function rewriteUpstreamErrorSseLine(line: string): string;
/** Rewrite a whole non-stream JSON error body, or null if it is unrelated. */
export declare function rewriteUpstreamErrorBody(text: string): string | null;
/** Classify a non-stream response body for the Anthropic adapter. */
export declare function classifyUpstreamErrorFromBody(text: string): ClassifiedUpstreamError | null;
export {};
