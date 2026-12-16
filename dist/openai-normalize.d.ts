export interface BodyNormalization {
    body: Record<string, unknown>;
    changed: boolean;
}
export declare function normalizeOpenAIToolChoice(body: Record<string, unknown>): BodyNormalization;
/**
 * Downgrade OpenAI's "developer" role to "system". SDKs routinely emit it for
 * any endpoint they assume to be OpenAI-compatible; DevEco's Role enum has no
 * such member and answers with a 400 before the model is ever called.
 */
export declare function normalizeOpenAIDeveloperRole(body: Record<string, unknown>): BodyNormalization;
/**
 * Translate OpenAI's newer `max_completion_tokens` into DevEco's `max_tokens`.
 * The upstream ignores the former, so the cap never applies: the model then
 * runs to its own default limit and the non-streaming gateway drops the
 * connection mid-generation. A non-numeric value is simply dropped.
 */
export declare function normalizeOpenAIMaxTokens(body: Record<string, unknown>): BodyNormalization;
/**
 * Clamp an explicit output cap onto the limit the DevEco channel declares for
 * this model. A client that assumes the public model's 131K would otherwise
 * push the request past the product cap; lowering it is friendlier than an
 * upstream 400, and the request still produces a complete answer.
 */
export declare function normalizeOpenAIOutputLimit(body: Record<string, unknown>): BodyNormalization;
/**
 * Snap a client-supplied effort onto a tier the model's cloud config declares.
 * Generic clients speak the wider OpenAI vocabulary — opencode's defaults, and
 * this proxy's own Anthropic budget mapping, both produce `medium` — while the
 * cloud declares only what the model understands (GLM-5.3: low|high|max). A
 * tier outside that list is not rejected; it silently lands on undefined
 * behaviour, which measured as the *heaviest* reasoning of all tiers (medium →
 * 352 chars vs high → 103). Ties go to the stronger tier so a snap never
 * quietly weakens a request. A value from an unknown vocabulary is passed
 * through untouched for the upstream to judge.
 */
export declare function snapEffortToDeclared(value: string, levels: string[]): string;
export declare function normalizeOpenAIReasoningEffort(body: Record<string, unknown>): BodyNormalization;
/**
 * DevEco's GLM models think *inline*: the reasoning is written into `content`
 * and closed by a stray `</think>` with no opening tag, so a client renders the
 * model talking to itself as part of the answer. The upstream chat template
 * routes that reasoning to `reasoning_content` instead when `enable_thinking`
 * is set — verified with GLM-5.3, harmless for DeepSeek (which already reports
 * `reasoning_content`) and the VL fallback
 * — and `anthropic-transform.ts` already maps `reasoning_content` onto a
 * thinking block, so both wire protocols end up with clean content.
 *
 * This asks for the reasoning to be *reported* on the channel built for it. It
 * is not a thinking switch: the level (`reasoning_effort`) passes through
 * untouched, and these models cannot stop thinking upstream anyway
 * (`enable_thinking:false` and `thinking:{type:"disabled"}` were both measured
 * to have no effect on GLM-5.3). A client that set the flag itself keeps its
 * choice.
 */
export declare function normalizeOpenAIThinkingSplit(body: Record<string, unknown>): BodyNormalization;
/**
 * A turn answered before this proxy requested a separate reasoning channel — or
 * pasted back verbatim by a client — can leave `<reasoning></think>answer` in
 * an assistant message. Sending that scratchpad upstream again wastes context
 * and teaches the model that thinking out loud in `content` is the expected
 * format, so only the answer after the last closing tag is kept.
 */
export declare function normalizeOpenAIAssistantThink(body: Record<string, unknown>): BodyNormalization;
/**
 * Apply every DevEco chat-completions quirk in one pass: message rewrites
 * first (roles and leftover inline reasoning), then the token cap, then the
 * thinking channel, then tool_choice, which may narrow `tools` and therefore
 * has to run last.
 */
export declare function normalizeOpenAIChatBody(body: Record<string, unknown>): BodyNormalization;
