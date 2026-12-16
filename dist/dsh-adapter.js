// DSH (DeepSeek Harness) LLM adapter for the local DevEco proxy.
//
// The upstream opencode-deveco project exposes DevEco Code through a local
// OpenAI-compatible proxy because opencode's released binary does not load
// external auth hooks. DSH has a native provider-adapter seam, so this file
// bridges DSH's provider-neutral LLM vocabulary to that proxy. The proxy keeps
// owning OAuth, token refresh, DevEco URL/header quirks, queueing and retries.
import { DEVECO_DEFAULTS, DEVECO_MODEL_LIMITS, exposedModelId, } from "./config.js";
const DEFAULT_MODEL_CACHE_MS = 60_000;
const MODEL_FETCH_TIMEOUT_MS = 15_000;
const DEFAULT_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
/** Error carrying the two own properties DSH's adapter boundary normalizes. */
export class LlmAdapterError extends Error {
    code;
    failure;
    constructor(message, code, extra = {}) {
        super(message);
        this.name = "LlmAdapterError";
        this.code = code;
        this.failure = { message, code, ...extra };
    }
}
const KNOWN_EFFORTS = ["low", "high", "max"];
function positiveInt(value) {
    return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}
function stringArray(value) {
    if (!Array.isArray(value))
        return undefined;
    const items = value.filter((item) => typeof item === "string" && item.length > 0);
    return items.length > 0 ? items : undefined;
}
function modalitiesOf(model) {
    const raw = model.input_modalities;
    const known = (raw ?? []).filter((item) => item === "text" || item === "image");
    if (known.length > 0)
        return known.includes("text") ? known : ["text", ...known];
    // Fallbacks for an already-running older proxy whose /v2/models lacks the
    // DSH metadata extension, plus unknown models that might still be text-only.
    if (model.id.startsWith("DeepSeek-V4.1-Flash"))
        return ["text", "image"];
    return ["text"];
}
function reasoningOf(model) {
    let efforts = (model.reasoning_efforts ?? []).filter((level) => level.length > 0);
    if (efforts.length === 0) {
        if (model.id.startsWith("GLM-5.3") || model.id.startsWith("DeepSeek-V4.1-Flash")) {
            efforts = [...KNOWN_EFFORTS];
        }
        else {
            return undefined;
        }
    }
    const seen = new Set();
    const unique = efforts.filter((level) => {
        if (seen.has(level))
            return false;
        seen.add(level);
        return true;
    });
    if (unique.length === 0)
        return undefined;
    const declaredDefault = typeof model.default_reasoning_effort === "string"
        ? model.default_reasoning_effort
        : undefined;
    const defaultEffort = declaredDefault !== undefined && seen.has(declaredDefault)
        ? declaredDefault
        : model.id.startsWith("GLM-5.3") || model.id.startsWith("DeepSeek-V4.1-Flash")
            ? (seen.has("high") ? "high" : undefined)
            : undefined;
    return {
        efforts: unique.map((id) => ({ id, name: id })),
        ...(defaultEffort === undefined ? {} : { defaultEffort }),
    };
}
function staticRemoteModels() {
    const blacklist = new Set((DEVECO_DEFAULTS.taskDefaultModelMap.blacklist ?? "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean));
    return Object.entries(DEVECO_DEFAULTS.provider.models)
        .filter(([id]) => !blacklist.has(id))
        .map(([upstreamId, raw]) => {
        const info = raw;
        const effortIds = info.variants ? Object.keys(info.variants) : [];
        const defaultEffort = typeof info.options?.reasoningEffort === "string"
            ? info.options.reasoningEffort
            : undefined;
        return {
            id: exposedModelId(upstreamId),
            ...(info.limit?.context ? { context_length: info.limit.context } : {}),
            ...(info.limit?.output ? { max_output_tokens: info.limit.output } : {}),
            ...(effortIds.length > 0 ? { reasoning_efforts: effortIds } : {}),
            ...(defaultEffort ? { default_reasoning_effort: defaultEffort } : {}),
            ...(info.modalities?.input ? { input_modalities: [...info.modalities.input] } : {}),
            fallback: true,
        };
    });
}
function staticModelFor(id) {
    const exact = staticRemoteModels().find((model) => model.id === id);
    if (exact)
        return exact;
    // Legacy alias accepted by the proxy but hidden from the public list.
    if (id === "GLM-5.1-DevEco" || id === "GLM-5.1") {
        const limits = DEVECO_MODEL_LIMITS["GLM-5.1"];
        return {
            id,
            context_length: limits?.context,
            max_output_tokens: limits?.output,
            reasoning_efforts: [...KNOWN_EFFORTS],
            default_reasoning_effort: "high",
            input_modalities: ["text"],
            fallback: true,
        };
    }
    return undefined;
}
function joinText(content) {
    return content
        .filter((block) => block.type === "text" && typeof block.text === "string")
        .map((block) => block.text)
        .join("");
}
function imageRef(block) {
    const attachment = block.attachment;
    if (!attachment || typeof attachment !== "object")
        return undefined;
    const candidate = attachment;
    if (typeof candidate.attachmentId !== "string"
        || typeof candidate.mediaType !== "string"
        || typeof candidate.bytes !== "number"
        || typeof candidate.width !== "number"
        || typeof candidate.height !== "number")
        return undefined;
    return candidate;
}
function dataUrl(version) {
    return `data:${version.mediaType};base64,${Buffer.from(version.data).toString("base64")}`;
}
/**
 * Convert DSH conversation history into OpenAI Chat Completions messages.
 * Images are resolved only for user messages; images returned by tools are
 * represented by a text placeholder because DevEco's tool-role schema is
 * string-oriented.
 */
export async function toOpenAIMessages(options, getAttachments) {
    const out = [];
    const imageCache = new Map();
    if (typeof options.system === "string" && options.system.length > 0) {
        out.push({ role: "system", content: options.system });
    }
    const resolveImage = async (ref, signal) => {
        const cached = imageCache.get(ref.attachmentId);
        if (cached !== undefined)
            return cached;
        const attachments = getAttachments();
        if (!attachments) {
            throw new LlmAdapterError("DevEco image input requires DSH's durable attachment service, which is not mounted", "UNSUPPORTED_CONTENT");
        }
        const version = await attachments.readImageRequest(ref, { width: ref.width, height: ref.height, maxBytes: DEFAULT_IMAGE_MAX_BYTES }, signal);
        const url = dataUrl(version);
        imageCache.set(ref.attachmentId, url);
        return url;
    };
    for (const message of options.messages) {
        switch (message.role) {
            case "system": {
                const text = joinText(message.content);
                if (text.length > 0)
                    out.push({ role: "system", content: text });
                break;
            }
            case "developer": {
                // Tool-update blocks are projected away by the harness for adapters
                // that declare no tool-update capability; any text remains a system note.
                const text = joinText(message.content);
                if (text.length > 0)
                    out.push({ role: "system", content: text });
                break;
            }
            case "user": {
                const parts = [];
                let hasImage = false;
                for (const block of message.content) {
                    if (block.type === "text" && typeof block.text === "string") {
                        if (block.text.length > 0)
                            parts.push({ type: "text", text: block.text });
                        continue;
                    }
                    if (block.type === "image") {
                        const ref = imageRef(block);
                        if (block.offloaded === true || !ref) {
                            const id = ref?.attachmentId ?? "unknown";
                            parts.push({ type: "text", text: `[image omitted: ${id}]` });
                            continue;
                        }
                        try {
                            const url = await resolveImage(ref, undefined);
                            parts.push({ type: "image_url", image_url: { url } });
                            hasImage = true;
                        }
                        catch (error) {
                            if (error instanceof LlmAdapterError)
                                throw error;
                            throw new LlmAdapterError(`failed to resolve DevEco request image ${ref.attachmentId}: ${errorMessage(error)}`, "UNSUPPORTED_CONTENT");
                        }
                        continue;
                    }
                    if (block.type === "file") {
                        const attachment = block.attachment;
                        parts.push({
                            type: "text",
                            text: `[file attachment: ${attachment?.name ?? attachment?.attachmentId ?? "unknown"}]`,
                        });
                    }
                }
                if (!hasImage) {
                    out.push({ role: "user", content: parts.map((part) => part.type === "text" ? part.text : "").join("") });
                }
                else {
                    out.push({ role: "user", content: parts });
                }
                break;
            }
            case "assistant": {
                const text = joinText(message.content);
                const reasoning = message.content
                    .filter((block) => block.type === "reasoning" && typeof block.text === "string")
                    .map((block) => block.text)
                    .join("");
                const toolCalls = message.content
                    .filter((block) => block.type === "tool-call")
                    .map((block) => ({
                    id: typeof block.id === "string" && block.id.length > 0 ? block.id : `call_${out.length}`,
                    type: "function",
                    function: {
                        name: block.name ?? "",
                        arguments: typeof block.arguments === "string" ? block.arguments : JSON.stringify(block.arguments ?? {}),
                    },
                }))
                    .filter((call) => call.function.name.length > 0);
                const assistant = {
                    role: "assistant",
                    content: text.length > 0 ? text : "",
                    ...(reasoning.length > 0 ? { reasoning_content: reasoning } : {}),
                    ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
                };
                out.push(assistant);
                break;
            }
            case "tool": {
                const callId = message.toolCallId ?? message.source?.callId;
                if (typeof callId !== "string" || callId.length === 0) {
                    throw new LlmAdapterError("tool-role message has no tool call id", "INVALID_REQUEST");
                }
                const text = joinText(message.content);
                const imageNotes = message.content
                    .filter((block) => block.type === "image")
                    .map((block) => `[tool returned an image: ${imageRef(block)?.attachmentId ?? "unknown"}]`);
                out.push({
                    role: "tool",
                    tool_call_id: callId,
                    content: [text, ...imageNotes].filter(Boolean).join("\n"),
                });
                break;
            }
            default:
                break;
        }
    }
    return out;
}
export function openAIToolsOf(tools) {
    if (!tools || tools.length === 0)
        return undefined;
    const converted = tools
        .filter((tool) => !tool.deferLoading)
        .map((tool) => ({
        type: "function",
        function: {
            name: tool.name,
            description: tool.description,
            parameters: tool.parameters ?? { type: "object", properties: {} },
        },
    }));
    return converted.length > 0 ? converted : undefined;
}
export async function buildRequestBody(options, getAttachments) {
    const messages = await toOpenAIMessages(options, getAttachments);
    const tools = openAIToolsOf(options.tools);
    const body = {
        model: options.model,
        messages,
        stream: true,
    };
    if (tools)
        body.tools = tools;
    if (typeof options.reasoningEffort === "string" && options.reasoningEffort.length > 0) {
        body.reasoning_effort = options.reasoningEffort;
    }
    if (typeof options.temperature === "number" && Number.isFinite(options.temperature)) {
        body.temperature = options.temperature;
    }
    if (typeof options.maxTokens === "number" && Number.isFinite(options.maxTokens) && options.maxTokens > 0) {
        body.max_tokens = Math.floor(options.maxTokens);
    }
    if (Array.isArray(options.stop) && options.stop.length > 0)
        body.stop = options.stop;
    return { body, messages };
}
function contentText(value) {
    if (typeof value === "string")
        return value;
    if (Array.isArray(value)) {
        return value
            .map((part) => {
            if (part && typeof part === "object") {
                const candidate = part;
                return candidate.type === "text" && typeof candidate.text === "string" ? candidate.text : "";
            }
            return "";
        })
            .join("");
    }
    return "";
}
function firstNonEmptyString(...values) {
    for (const value of values) {
        if (typeof value === "string" && value.length > 0)
            return value;
    }
    return "";
}
function mapUsage(raw) {
    const prompt = positiveInt(raw.prompt_tokens) ?? 0;
    const completion = positiveInt(raw.completion_tokens) ?? 0;
    const cached = positiveInt(raw.prompt_tokens_details?.cached_tokens) ?? 0;
    const reportedTotal = positiveInt(raw.total_tokens);
    const derivedTotal = prompt + completion > 0 ? prompt + completion : undefined;
    const total = reportedTotal ?? derivedTotal;
    const reasoning = positiveInt(raw.completion_tokens_details?.reasoning_tokens);
    return {
        inputTokens: Math.max(0, prompt - cached),
        outputTokens: completion,
        ...(total === undefined ? {} : { totalTokens: total }),
        ...(cached > 0 ? { cacheReadTokens: cached } : {}),
        ...(reasoning === undefined ? {} : { reasoningTokens: reasoning }),
    };
}
function isToolBlock(block) {
    return block.type === "tool-call";
}
function finishKind(finishReason, hasToolCalls) {
    if (finishReason === "length" || finishReason === "max_tokens" || finishReason === "max-tokens") {
        return "max-tokens";
    }
    if (hasToolCalls)
        return "tool-calls";
    return "stop";
}
/**
 * Translate OpenAI Chat Completions deltas into DSH StreamChunk values.
 * One instance serves one model response. The caller must call finishChunks()
 * exactly once after the last response chunk.
 */
export class OpenAIStreamTranslator {
    nextIndex = 0;
    textBlock = null;
    reasoningBlock = null;
    toolBlocks = new Map();
    finishReason = null;
    usage;
    createdBlocks = 0;
    ensureTextBlock(out) {
        if (this.textBlock === null) {
            const block = { index: this.nextIndex++, type: "text", text: "", ended: false };
            this.textBlock = block;
            this.createdBlocks++;
            out.push({ type: "block-start", index: block.index, blockType: "text" });
        }
        return this.textBlock;
    }
    ensureReasoningBlock(out) {
        if (this.reasoningBlock === null) {
            const block = { index: this.nextIndex++, type: "reasoning", text: "", ended: false };
            this.reasoningBlock = block;
            this.createdBlocks++;
            out.push({ type: "block-start", index: block.index, blockType: "reasoning" });
        }
        return this.reasoningBlock;
    }
    pushToolCall(raw) {
        const out = [];
        const openaiIndex = typeof raw.index === "number" ? raw.index : 0;
        let block = this.toolBlocks.get(openaiIndex);
        const created = block === undefined;
        if (block === undefined) {
            block = {
                index: this.nextIndex++,
                type: "tool-call",
                id: firstNonEmptyString(raw.id) || `call_${openaiIndex}`,
                name: "",
                announcedName: "",
                arguments: "",
                ended: false,
            };
            this.toolBlocks.set(openaiIndex, block);
            this.createdBlocks++;
            out.push({ type: "block-start", index: block.index, blockType: "tool-call" });
        }
        const incomingId = firstNonEmptyString(raw.id);
        if (incomingId.length > 0)
            block.id = incomingId;
        const incomingName = firstNonEmptyString(raw.function?.name);
        if (incomingName.length > 0 && block.name.length === 0)
            block.name = incomingName;
        const nameChanged = block.name.length > 0 && block.name !== block.announcedName;
        if (nameChanged)
            block.announcedName = block.name;
        let argumentsDelta = "";
        const incomingArguments = raw.function?.arguments;
        if (typeof incomingArguments === "string")
            argumentsDelta = incomingArguments;
        else if (incomingArguments && typeof incomingArguments === "object") {
            argumentsDelta = JSON.stringify(incomingArguments);
        }
        if (argumentsDelta.length > 0)
            block.arguments += argumentsDelta;
        if (created || nameChanged || argumentsDelta.length > 0) {
            out.push({
                type: "tool-call-delta",
                index: block.index,
                id: block.id,
                ...(nameChanged ? { name: block.name } : {}),
                argumentsDelta,
            });
        }
        return out;
    }
    pushChunk(raw) {
        const out = [];
        if (raw.usage)
            this.usage = mapUsage(raw.usage);
        const choice = raw.choices?.[0];
        if (!choice)
            return out;
        if (typeof choice.finish_reason === "string" && choice.finish_reason.length > 0) {
            this.finishReason = choice.finish_reason;
        }
        const delta = choice.delta;
        if (!delta)
            return out;
        const reasoning = contentText(firstNonEmptyStringDelta(delta.reasoning_content, delta.reasoning));
        if (reasoning.length > 0) {
            const block = this.ensureReasoningBlock(out);
            block.text += reasoning;
            out.push({ type: "reasoning-delta", index: block.index, text: reasoning });
        }
        const text = contentText(delta.content);
        if (text.length > 0) {
            const block = this.ensureTextBlock(out);
            block.text += text;
            out.push({ type: "text-delta", index: block.index, text });
        }
        if (Array.isArray(delta.tool_calls)) {
            for (const call of delta.tool_calls)
                out.push(...this.pushToolCall(call));
        }
        return out;
    }
    /** Feed a non-streaming assistant message (used when a gateway ignores stream). */
    pushMessage(raw) {
        const out = [];
        const reasoning = contentText(firstNonEmptyStringDelta(raw.reasoning_content, raw.reasoning));
        if (reasoning.length > 0) {
            const block = this.ensureReasoningBlock(out);
            block.text += reasoning;
            out.push({ type: "reasoning-delta", index: block.index, text: reasoning });
        }
        const text = contentText(raw.content);
        if (text.length > 0) {
            const block = this.ensureTextBlock(out);
            block.text += text;
            out.push({ type: "text-delta", index: block.index, text });
        }
        if (Array.isArray(raw.tool_calls)) {
            raw.tool_calls.forEach((call, index) => {
                out.push(...this.pushToolCall({ ...call, index: call.index ?? index }));
            });
        }
        return out;
    }
    setFinishReason(reason) {
        if (typeof reason === "string" && reason.length > 0)
            this.finishReason = reason;
    }
    setUsage(raw) {
        if (raw)
            this.usage = mapUsage(raw);
    }
    get blockCount() {
        return this.createdBlocks;
    }
    finishChunks() {
        const out = [];
        const blocks = [];
        if (this.textBlock)
            blocks.push(this.textBlock);
        if (this.reasoningBlock)
            blocks.push(this.reasoningBlock);
        blocks.push(...this.toolBlocks.values());
        blocks.sort((left, right) => left.index - right.index);
        for (const block of blocks) {
            if (block.ended)
                continue;
            block.ended = true;
            if (block.type === "text" || block.type === "reasoning") {
                out.push({
                    type: "block-end",
                    index: block.index,
                    block: { type: block.type, text: block.text },
                });
                continue;
            }
            if (!isToolBlock(block))
                continue;
            if (block.name.length === 0) {
                throw new LlmAdapterError("DevEco returned a tool call without a function name", "MALFORMED_RESPONSE");
            }
            out.push({
                type: "block-end",
                index: block.index,
                block: { type: "tool-call", id: block.id, name: block.name, arguments: block.arguments },
            });
        }
        if (this.usage)
            out.push({ type: "usage", usage: this.usage });
        out.push({
            type: "finish",
            reason: { kind: finishKind(this.finishReason, this.toolBlocks.size > 0) },
        });
        return out;
    }
}
function firstNonEmptyStringDelta(...values) {
    return firstNonEmptyString(...values);
}
// ---------------------------------------------------------------------------
// SSE reader and payload helpers
// ---------------------------------------------------------------------------
/**
 * Yield each SSE event's joined `data:` payload. Comment lines and non-data
 * fields are ignored; CRLF and blank-line event boundaries are both handled.
 */
export async function* readSseData(body) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let pending = "";
    let dataLines = [];
    const takeEvent = () => {
        if (dataLines.length === 0)
            return undefined;
        const payload = dataLines.join("\n");
        dataLines = [];
        return payload;
    };
    const consumeLine = (line) => {
        const clean = line.endsWith("\r") ? line.slice(0, -1) : line;
        if (clean === "")
            return takeEvent();
        if (clean.startsWith(":"))
            return undefined;
        if (clean.startsWith("data:")) {
            let data = clean.slice(5);
            if (data.startsWith(" "))
                data = data.slice(1);
            dataLines.push(data);
        }
        return undefined;
    };
    let consumed = false;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done)
                break;
            if (value)
                pending += decoder.decode(value, { stream: true });
            let newline;
            while ((newline = pending.indexOf("\n")) >= 0) {
                const line = pending.slice(0, newline);
                pending = pending.slice(newline + 1);
                const payload = consumeLine(line);
                if (payload !== undefined)
                    yield payload;
            }
        }
        pending += decoder.decode();
        if (pending.length > 0) {
            for (const line of pending.split("\n")) {
                const payload = consumeLine(line);
                if (payload !== undefined)
                    yield payload;
            }
        }
        const tail = takeEvent();
        if (tail !== undefined)
            yield tail;
        consumed = true;
    }
    finally {
        // The caller breaks on [DONE] before the server necessarily closes the
        // body; cancel an unread remainder so the loopback keep-alive socket is
        // not retained until garbage collection.
        if (!consumed)
            await reader.cancel().catch(() => undefined);
        reader.releaseLock();
    }
}
function errorFromObject(error) {
    if (typeof error === "string" && error.length > 0)
        return { message: error };
    if (!error || typeof error !== "object")
        return undefined;
    const candidate = error;
    const rawMessage = candidate.message;
    const rawCode = candidate.code;
    const rawType = candidate.type;
    const message = typeof rawMessage === "string" && rawMessage.length > 0
        ? rawMessage
        : JSON.stringify(error);
    const status = positiveInt(candidate.status) ?? positiveInt(candidate.status_code);
    return {
        message,
        ...(typeof rawCode === "string" ? { code: rawCode } : {}),
        ...(typeof rawType === "string" ? { type: rawType } : {}),
        ...(status === undefined ? {} : { status }),
    };
}
export function extractPayloadError(payload) {
    if (!payload || typeof payload !== "object")
        return undefined;
    const record = payload;
    if ("error" in record)
        return errorFromObject(record.error);
    return undefined;
}
function classifyError(parsed, fallbackStatus) {
    const haystack = `${parsed.code ?? ""} ${parsed.type ?? ""} ${parsed.message}`.toLowerCase();
    const status = parsed.status ?? fallbackStatus;
    let code = "UNKNOWN";
    if (haystack.includes("context_length_exceeded")
        || haystack.includes("context length")
        || haystack.includes("context window")
        || haystack.includes("overlimitrequestbody")
        || haystack.includes("maximum context"))
        code = "CONTEXT_WINDOW_EXCEEDED";
    else if (haystack.includes("queuecapacityexceeded") || haystack.includes("rate_limit") || haystack.includes("rate limit"))
        code = "RATE_LIMIT";
    else if (haystack.includes("creditexhausted") || haystack.includes("insufficient_credit") || haystack.includes("insufficient credit") || haystack.includes("insufficient_quota"))
        code = "QUOTA";
    else if (haystack.includes("real-name") || haystack.includes("real name") || haystack.includes("实名"))
        code = "INVALID_REQUEST";
    else if (haystack.includes("invalidmodel") || haystack.includes("model_not_found") || haystack.includes("model not found"))
        code = "MODEL_UNSUPPORTED";
    else if (haystack.includes("invalid_request"))
        code = "INVALID_REQUEST";
    else if (haystack.includes("auth_error") || haystack.includes("authentication") || status === 401 || status === 403)
        code = "AUTH";
    else if (status === 400 || status === 404 || status === 422)
        code = "INVALID_REQUEST";
    else if (haystack.includes("api_error") || (status !== undefined && status >= 500))
        code = "SERVER";
    else if (status !== undefined && status >= 400)
        code = `HTTP_${status}`;
    return new LlmAdapterError(parsed.message, code, status === undefined ? {} : { status });
}
function statusCodeFor(status) {
    if (status === 401 || status === 403)
        return "AUTH";
    if (status === 429)
        return "RATE_LIMIT";
    if (status === 400 || status === 404 || status === 422)
        return "INVALID_REQUEST";
    if (status >= 500)
        return "SERVER";
    return `HTTP_${status}`;
}
function errorMessage(error) {
    if (error instanceof Error)
        return error.message;
    return String(error);
}
// ---------------------------------------------------------------------------
// Adapter
// ---------------------------------------------------------------------------
/**
 * DSH LLM adapter exposing the `deveco` provider route through the local
 * DevEco proxy. It intentionally talks to the proxy over loopback HTTP, so the
 * upstream project's OAuth and forwarding code stays the single source of truth.
 */
export class DevEcoAdapter {
    baseURL;
    ensureProxy;
    getAttachments;
    userAgent;
    fetchImpl;
    log;
    modelCacheMs;
    modelCache;
    constructor(options) {
        this.baseURL = options.baseURL.replace(/\/+$/, "");
        this.ensureProxy = options.ensureProxy;
        this.getAttachments = options.getAttachments ?? (() => undefined);
        this.userAgent = options.userAgent ?? "dsh-deveco/0.1.0";
        this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
        this.log = options.log;
        this.modelCacheMs = options.modelCacheMs ?? DEFAULT_MODEL_CACHE_MS;
    }
    providerInfo(provider) {
        return { id: provider, name: "DevEco Code" };
    }
    providerRetryPolicy(_provider) {
        return undefined;
    }
    imageRequestPricing(_provider, _model) {
        return undefined;
    }
    imageRequestTarget(_provider, _model, image) {
        return { width: image.width, height: image.height, maxBytes: DEFAULT_IMAGE_MAX_BYTES };
    }
    async requestModels(signal) {
        const now = Date.now();
        if (this.modelCache && now - this.modelCache.at < this.modelCacheMs)
            return this.modelCache.models;
        try {
            await this.ensureProxy();
            const timeout = AbortSignal.timeout(MODEL_FETCH_TIMEOUT_MS);
            const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
            const response = await this.fetchImpl(`${this.baseURL}/v2/models`, {
                headers: {
                    authorization: "Bearer dsh-deveco-local-proxy",
                    "user-agent": this.userAgent,
                },
                signal: combined,
            });
            if (!response.ok)
                throw new Error(`HTTP ${response.status}`);
            const payload = (await response.json());
            if (!Array.isArray(payload.data))
                throw new Error("missing model data");
            const models = [];
            for (const entry of payload.data) {
                if (!entry || typeof entry.id !== "string" || entry.id.length === 0)
                    continue;
                models.push({
                    id: entry.id,
                    ...(positiveInt(entry.context_length) === undefined ? {} : { context_length: positiveInt(entry.context_length) }),
                    ...(positiveInt(entry.max_output_tokens) === undefined ? {} : { max_output_tokens: positiveInt(entry.max_output_tokens) }),
                    ...(stringArray(entry.reasoning_efforts) ? { reasoning_efforts: stringArray(entry.reasoning_efforts) } : {}),
                    ...(typeof entry.default_reasoning_effort === "string" && entry.default_reasoning_effort.length > 0
                        ? { default_reasoning_effort: entry.default_reasoning_effort }
                        : {}),
                    ...(stringArray(entry.input_modalities) ? { input_modalities: stringArray(entry.input_modalities) } : {}),
                });
            }
            if (models.length === 0)
                throw new Error("model list is empty");
            this.modelCache = { at: now, models };
            return models;
        }
        catch (error) {
            this.log?.warn?.(`deveco: using static model catalog (${errorMessage(error)})`);
            return staticRemoteModels();
        }
    }
    async listModels(provider) {
        const models = await this.requestModels();
        return models.map((model) => ({
            provider,
            id: model.id,
            name: model.id,
            inputModalities: modalitiesOf(model),
        }));
    }
    async resolveModel(provider, model, signal) {
        let remote = (await this.requestModels(signal)).find((entry) => entry.id === model);
        if (!remote)
            remote = staticModelFor(model);
        if (!remote) {
            return { provider, id: model, name: model, inputModalities: ["text"] };
        }
        const contextWindow = positiveInt(remote.context_length);
        const defaultMaxTokens = positiveInt(remote.max_output_tokens);
        const reasoning = reasoningOf(remote);
        return {
            provider,
            id: model,
            name: model,
            inputModalities: modalitiesOf(remote),
            ...(contextWindow === undefined ? {} : { context: { contextWindow } }),
            ...(defaultMaxTokens === undefined ? {} : { defaultMaxTokens }),
            ...(reasoning === undefined ? {} : { reasoning }),
        };
    }
    async prepareCall(provider, model, signal) {
        return {
            model: await this.resolveModel(provider, model, signal),
            stream: (options) => this.stream(options),
        };
    }
    async httpError(response) {
        let text = "";
        try {
            text = await response.text();
        }
        catch {
            /* ignore */
        }
        let parsed;
        if (text.length > 0) {
            try {
                const payload = JSON.parse(text);
                parsed = extractPayloadError(payload);
                if (!parsed && payload && typeof payload === "object") {
                    const record = payload;
                    if (typeof record.message === "string")
                        parsed = { message: record.message };
                }
            }
            catch {
                /* plain text body */
            }
        }
        if (!parsed)
            parsed = { message: text.slice(0, 2000) || `DevEco proxy returned HTTP ${response.status}` };
        return classifyError(parsed, response.status);
    }
    async *stream(options) {
        try {
            await this.ensureProxy();
        }
        catch (error) {
            throw new LlmAdapterError(`DevEco local proxy is unavailable: ${errorMessage(error)}`, "TRANSPORT");
        }
        const { body } = await buildRequestBody(options, this.getAttachments);
        const headers = {
            "content-type": "application/json",
            accept: "text/event-stream",
            authorization: "Bearer dsh-deveco-local-proxy",
            "user-agent": this.userAgent,
        };
        if (options.sessionId)
            headers["x-session-id"] = String(options.sessionId);
        let response;
        try {
            response = await this.fetchImpl(`${this.baseURL}/v2/chat/completions`, {
                method: "POST",
                headers,
                body: JSON.stringify(body),
                signal: options.signal,
            });
        }
        catch (error) {
            if (options.signal?.aborted || (error instanceof Error && error.name === "AbortError")) {
                throw new LlmAdapterError("DevEco request aborted", "ABORTED");
            }
            throw new LlmAdapterError(`DevEco proxy request failed: ${errorMessage(error)}`, "TRANSPORT");
        }
        if (!response.ok)
            throw await this.httpError(response);
        const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
        const translator = new OpenAIStreamTranslator();
        if (!contentType.includes("text/event-stream")) {
            let payload;
            try {
                payload = await response.json();
            }
            catch (error) {
                throw new LlmAdapterError(`DevEco proxy returned unreadable JSON: ${errorMessage(error)}`, "MALFORMED_RESPONSE");
            }
            const payloadError = extractPayloadError(payload);
            if (payloadError)
                throw classifyError(payloadError, response.status);
            const record = payload;
            const choice = record?.choices?.[0];
            if (!choice?.message)
                throw new LlmAdapterError("DevEco proxy returned an invalid completion", "MALFORMED_RESPONSE");
            translator.pushMessage(choice.message);
            translator.setFinishReason(choice.finish_reason);
            translator.setUsage(record?.usage);
            if (translator.blockCount === 0)
                throw new LlmAdapterError("DevEco returned an empty response", "EMPTY_RESPONSE");
            for (const chunk of translator.finishChunks())
                yield chunk;
            return;
        }
        if (!response.body)
            throw new LlmAdapterError("DevEco proxy returned no response body", "STREAM_CLOSED");
        let sawDone = false;
        try {
            for await (const payload of readSseData(response.body)) {
                const trimmed = payload.trim();
                if (trimmed.length === 0)
                    continue;
                if (trimmed === "[DONE]") {
                    sawDone = true;
                    break;
                }
                let parsedPayloads;
                try {
                    parsedPayloads = [JSON.parse(trimmed)];
                }
                catch {
                    parsedPayloads = [];
                    for (const line of trimmed.split("\n")) {
                        try {
                            parsedPayloads.push(JSON.parse(line));
                        }
                        catch {
                            /* skip an unparseable SSE data line */
                        }
                    }
                    if (parsedPayloads.length === 0) {
                        throw new LlmAdapterError("DevEco proxy sent an unreadable SSE payload", "MALFORMED_RESPONSE");
                    }
                }
                for (const item of parsedPayloads) {
                    const payloadError = extractPayloadError(item);
                    if (payloadError)
                        throw classifyError(payloadError);
                    for (const chunk of translator.pushChunk(item))
                        yield chunk;
                }
            }
        }
        catch (error) {
            if (error instanceof LlmAdapterError)
                throw error;
            if (options.signal?.aborted || (error instanceof Error && error.name === "AbortError")) {
                throw new LlmAdapterError("DevEco request aborted", "ABORTED");
            }
            throw new LlmAdapterError(`DevEco response stream failed: ${errorMessage(error)}`, "STREAM_CLOSED");
        }
        if (translator.blockCount === 0 && !sawDone) {
            throw new LlmAdapterError("DevEco response stream ended before a completion", "STREAM_CLOSED");
        }
        if (translator.blockCount === 0) {
            throw new LlmAdapterError("DevEco returned an empty response", "EMPTY_RESPONSE");
        }
        for (const chunk of translator.finishChunks())
            yield chunk;
    }
}
