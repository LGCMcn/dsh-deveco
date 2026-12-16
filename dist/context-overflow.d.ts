type JsonObject = Record<string, unknown>;
/** True when the payload is DevEco's structured overflow error or one of its
 * localized limit messages. Known gateway codes win over the text fallback. */
export declare function isContextOverflowPayload(payload: unknown): boolean;
/** Rewrite the payload into the standard error shape clients understand while
 * preserving the original gateway message. Returns null for other errors. */
export declare function normalizeContextOverflowPayload(payload: unknown): JsonObject | null;
/** Rewrite one SSE `data:` line when it carries a DevEco overflow error. */
export declare function rewriteContextOverflowSseLine(line: string): string;
/** Rewrite a whole non-stream JSON error body, or return null when it is not a
 * context-overflow response. */
export declare function rewriteContextOverflowBody(text: string): string | null;
/** Message for an Anthropic `error` event, or null when this is not overflow. */
export declare function contextOverflowMessage(payload: unknown): string | null;
/** Message for a non-stream response body, or null when this is not overflow. */
export declare function contextOverflowMessageFromBody(text: string): string | null;
export {};
