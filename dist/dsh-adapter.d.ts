export type ModelModality = "text" | "image";
export interface DshImageAttachmentRef {
    attachmentId: string;
    mediaType: string;
    bytes: number;
    width: number;
    height: number;
    name?: string;
}
export interface DshContentBlock {
    type: string;
    text?: string;
    attachment?: DshImageAttachmentRef | {
        attachmentId?: string;
        name?: string;
    };
    offloaded?: true;
    id?: string;
    name?: string;
    arguments?: string;
    toolName?: string;
}
export interface DshMessage {
    role: "system" | "developer" | "user" | "assistant" | "tool";
    id?: string;
    content: readonly DshContentBlock[];
    toolCallId?: string;
    source?: {
        kind?: string;
        callId?: string;
    };
    isError?: boolean;
}
export interface DshToolSchema {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
    deferLoading?: true;
}
export interface DshGenerateOptions {
    provider: string;
    model: string;
    reasoningEffort?: string;
    messages: readonly DshMessage[];
    system?: string;
    tools?: readonly DshToolSchema[];
    temperature?: number;
    maxTokens?: number;
    stop?: string[];
    signal?: AbortSignal;
    sessionId?: string;
    purpose?: string;
}
export interface DshTokenUsage {
    inputTokens: number;
    outputTokens: number;
    totalTokens?: number;
    cacheReadTokens?: number;
    cacheWriteTokens?: number;
    reasoningTokens?: number;
}
export type DshStreamChunk = {
    type: "block-start";
    index: number;
    blockType: "text" | "reasoning" | "tool-call";
} | {
    type: "text-delta";
    index: number;
    text: string;
} | {
    type: "reasoning-delta";
    index: number;
    text: string;
} | {
    type: "tool-call-delta";
    index: number;
    id: string;
    name?: string;
    argumentsDelta: string;
} | {
    type: "block-end";
    index: number;
    block: DshContentBlock;
} | {
    type: "usage";
    usage: DshTokenUsage;
} | {
    type: "finish";
    reason: {
        kind: "stop" | "tool-calls" | "max-tokens";
    };
};
export interface DshReasoningInfo {
    efforts: {
        id: string;
        name: string;
    }[];
    defaultEffort?: string;
}
export interface DshModelInfo {
    provider: string;
    id: string;
    name: string;
    description?: string;
    inputModalities?: ModelModality[];
}
export interface DshResolvedModelInfo extends DshModelInfo {
    context?: {
        contextWindow: number;
    };
    defaultMaxTokens?: number;
    reasoning?: DshReasoningInfo;
}
export interface DshLlmFailure {
    message: string;
    code: string;
    status?: number;
    providerRetryAfterMs?: number;
    requestId?: string;
    offloadImages?: number;
}
interface DshAttachments {
    readImageRequest(ref: DshImageAttachmentRef, target: {
        width: number;
        height: number;
        maxBytes: number;
    }, signal?: AbortSignal): Promise<{
        data: Uint8Array;
        mediaType: string;
    }>;
}
export interface AdapterLogger {
    debug?(...args: unknown[]): void;
    info?(...args: unknown[]): void;
    warn?(...args: unknown[]): void;
    error?(...args: unknown[]): void;
}
export interface DevEcoAdapterOptions {
    baseURL: string;
    ensureProxy: () => Promise<void> | void;
    getAttachments?: () => DshAttachments | undefined;
    userAgent?: string;
    fetchImpl?: typeof fetch;
    log?: AdapterLogger;
    modelCacheMs?: number;
}
/** Error carrying the two own properties DSH's adapter boundary normalizes. */
export declare class LlmAdapterError extends Error {
    readonly code: string;
    readonly failure: DshLlmFailure;
    constructor(message: string, code: string, extra?: Omit<DshLlmFailure, "message" | "code">);
}
interface OpenAITextPart {
    type: "text";
    text: string;
}
interface OpenAIImagePart {
    type: "image_url";
    image_url: {
        url: string;
    };
}
type OpenAIContentPart = OpenAITextPart | OpenAIImagePart;
export interface OpenAIChatMessage {
    role: "system" | "user" | "assistant" | "tool";
    content: string | OpenAIContentPart[] | null;
    tool_calls?: {
        id: string;
        type: "function";
        function: {
            name: string;
            arguments: string;
        };
    }[];
    tool_call_id?: string;
    reasoning_content?: string;
}
export interface OpenAITool {
    type: "function";
    function: {
        name: string;
        description: string;
        parameters: Record<string, unknown>;
    };
}
export interface BuildRequestBodyResult {
    body: Record<string, unknown>;
    messages: OpenAIChatMessage[];
}
/**
 * Convert DSH conversation history into OpenAI Chat Completions messages.
 * Images are resolved only for user messages; images returned by tools are
 * represented by a text placeholder because DevEco's tool-role schema is
 * string-oriented.
 */
export declare function toOpenAIMessages(options: Pick<DshGenerateOptions, "messages" | "system">, getAttachments: () => DshAttachments | undefined): Promise<OpenAIChatMessage[]>;
export declare function openAIToolsOf(tools: readonly DshToolSchema[] | undefined): OpenAITool[] | undefined;
export declare function buildRequestBody(options: DshGenerateOptions, getAttachments: () => DshAttachments | undefined): Promise<BuildRequestBodyResult>;
interface OpenAIUsage {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
    prompt_tokens_details?: {
        cached_tokens?: number;
    };
    completion_tokens_details?: {
        reasoning_tokens?: number;
    };
}
interface OpenAIToolCallDelta {
    index?: number;
    id?: string;
    type?: string;
    function?: {
        name?: string;
        arguments?: string | Record<string, unknown>;
    };
}
interface OpenAIChunk {
    choices?: {
        index?: number;
        delta?: {
            content?: unknown;
            reasoning_content?: unknown;
            reasoning?: unknown;
            tool_calls?: OpenAIToolCallDelta[];
        };
        message?: {
            content?: unknown;
            reasoning_content?: unknown;
            reasoning?: unknown;
            tool_calls?: OpenAIToolCallDelta[];
        };
        finish_reason?: string | null;
    }[];
    usage?: OpenAIUsage | null;
    error?: unknown;
}
/**
 * Translate OpenAI Chat Completions deltas into DSH StreamChunk values.
 * One instance serves one model response. The caller must call finishChunks()
 * exactly once after the last response chunk.
 */
export declare class OpenAIStreamTranslator {
    private nextIndex;
    private textBlock;
    private reasoningBlock;
    private readonly toolBlocks;
    private finishReason;
    private usage;
    private createdBlocks;
    private ensureTextBlock;
    private ensureReasoningBlock;
    private pushToolCall;
    pushChunk(raw: OpenAIChatDeltaChunk): DshStreamChunk[];
    /** Feed a non-streaming assistant message (used when a gateway ignores stream). */
    pushMessage(raw: {
        content?: unknown;
        reasoning_content?: unknown;
        reasoning?: unknown;
        tool_calls?: OpenAIToolCallDelta[];
    }): DshStreamChunk[];
    setFinishReason(reason: string | null | undefined): void;
    setUsage(raw: OpenAIUsage | null | undefined): void;
    get blockCount(): number;
    finishChunks(): DshStreamChunk[];
}
type OpenAIChatDeltaChunk = OpenAIChunk;
/**
 * Yield each SSE event's joined `data:` payload. Comment lines and non-data
 * fields are ignored; CRLF and blank-line event boundaries are both handled.
 */
export declare function readSseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string>;
interface ParsedError {
    message: string;
    code?: string;
    type?: string;
    status?: number;
}
export declare function extractPayloadError(payload: unknown): ParsedError | undefined;
/**
 * DSH LLM adapter exposing the `deveco` provider route through the local
 * DevEco proxy. It intentionally talks to the proxy over loopback HTTP, so the
 * upstream project's OAuth and forwarding code stays the single source of truth.
 */
export declare class DevEcoAdapter {
    private readonly baseURL;
    private readonly ensureProxy;
    private readonly getAttachments;
    private readonly userAgent;
    private readonly fetchImpl;
    private readonly log?;
    private readonly modelCacheMs;
    private modelCache;
    constructor(options: DevEcoAdapterOptions);
    providerInfo(provider: string): {
        id: string;
        name: string;
    };
    providerRetryPolicy(_provider: string): undefined;
    imageRequestPricing(_provider: string, _model: string): undefined;
    imageRequestTarget(_provider: string, _model: string, image: DshImageAttachmentRef): {
        width: number;
        height: number;
        maxBytes: number;
    };
    private requestModels;
    listModels(provider: string): Promise<DshModelInfo[]>;
    resolveModel(provider: string, model: string, signal?: AbortSignal): Promise<DshResolvedModelInfo>;
    prepareCall(provider: string, model: string, signal?: AbortSignal): Promise<{
        model: DshResolvedModelInfo;
        stream: (options: DshGenerateOptions) => AsyncIterable<DshStreamChunk>;
    }>;
    private httpError;
    stream(options: DshGenerateOptions): AsyncGenerator<DshStreamChunk>;
}
export {};
