export interface ImageRoutingResult {
    /** The body to send upstream (same object when nothing changed). */
    body: Record<string, unknown>;
    /** Model id the client asked for. */
    requestedModel: string;
    /** Model id the request actually goes to. */
    upstreamModel: string;
    /** True when the turn was redirected to the vision model. */
    rerouted: boolean;
    /** True when old image history was replaced with placeholders. */
    imagesStripped: boolean;
}
export declare function visionModelId(): string;
/**
 * Models treated as unable to consume images. In order of precedence:
 *
 *   1. `DEVECO_TEXT_ONLY_MODELS`, when set — an explicit operator override;
 *   2. the upstream model config's `input_modalities`, once cached — the
 *      authoritative answer, so a model the upstream adds or changes needs no
 *      code change here;
 *   3. `DEVECO_TEXT_ONLY_MODELS` the constant — only while no config is cached
 *      (cold start, offline, not logged in), where guessing beats rerouting
 *      nothing.
 */
export declare function textOnlyModelIds(): Set<string>;
export declare function messageHasImage(msg: unknown): boolean;
export declare function anyMessageHasImage(messages: unknown): boolean;
/**
 * Whether the current turn's input carries an image. The current turn is the
 * message tail after the last assistant message (or all messages for a first
 * turn). This covers both a user message with an image and a `tool` message
 * that returned a screenshot as tool_result.
 */
export declare function currentTurnHasImage(messages: unknown): boolean;
/** Whether the newest user message carries an image. */
export declare function newestUserMessageHasImage(messages: unknown): boolean;
/** Replace image parts with a text placeholder, keeping everything else. */
export declare function stripImages(messages: unknown): unknown;
/**
 * Decide and apply the vision routing for one request body.
 * Returns null when the body has no usable model id (caller forwards as-is).
 */
export declare function applyVisionRouting(body: Record<string, unknown>): ImageRoutingResult | null;
