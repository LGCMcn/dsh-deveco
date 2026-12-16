import http from "node:http";
import { DEVECO_DEFAULTS, DEVECO_BASE_URL } from "./config.js";
export interface ProxyOptions {
    port?: number;
    hostname?: string;
}
/**
 * An idle budget for one upstream call: aborts only after the backend has been
 * silent for `idleMs`. `touch()` restarts the clock on every byte received;
 * `done()` disarms it once the turn is over.
 */
export declare function idleBudget(idleMs: number): {
    signal: AbortSignal;
    touch: () => void;
    done: () => void;
};
/**
 * Combine abort signals the way `AbortSignal.any` does. That API only exists
 * from Node 18.17/20.3 on, and this package still supports Node 18, so the
 * merge is done by hand. Sources are per-request objects that die with their
 * request, so the listeners cannot accumulate.
 */
export declare function mergeAbortSignals(...signals: AbortSignal[]): AbortSignal;
/**
 * How an `acquire` ended: `admitted` = slot granted (the caller then owes one
 * `release()`), `abandoned` = the caller gave up while queued (no slot, nothing
 * owed), `queue-full` = the queue was at capacity, so the request was refused
 * and never entered it.
 */
export type AcquireOutcome = "admitted" | "abandoned" | "queue-full";
/**
 * FIFO semaphore capping how many upstream requests run at once. DevEco
 * throttles bursts per account, so a burst degrades into a queue instead of a
 * failure; waiters are admitted in arrival order. The width comes from
 * `DEVECO_MAX_CONCURRENCY` (1 = strictly one at a time).
 *
 * `cooldownMs` (from `DEVECO_QUEUE_COOLDOWN_SEC`) pauses before a waiter is let
 * through, so consecutive turns don't hammer the backend back-to-back. Only
 * requests that actually had to queue pay it — one that finds a free slot
 * starts immediately.
 *
 * The queue itself is bounded by `maxQueue` (from `DEVECO_MAX_QUEUE`): a
 * request arriving at a full queue is refused (`queue-full`) rather than
 * stacked, so the backlog can't grow without limit behind a long turn.
 */
export declare class ConcurrencyGate {
    private readonly limit;
    private readonly cooldownMs;
    private readonly maxQueue;
    private active;
    private readonly waiters;
    constructor(limit: number, cooldownMs?: number, maxQueue?: number);
    /**
     * Take a slot, or wait for one. `admitted` means the caller owes exactly one
     * `release()`; `abandoned` means `signal` aborted while queued, in which case
     * no slot was taken and nothing is owed. Without the signal an abandoned
     * waiter was still admitted later, just to notice its client was gone, and
     * that hand-over cost the queue another cooldown. `queue-full` means the
     * queue already held `maxQueue` waiters: the request was not accepted, so a
     * burst is answered with 429s instead of unbounded waiting.
     */
    acquire(label: string, signal?: AbortSignal): Promise<AcquireOutcome>;
    release(): void;
    /**
     * Drop a waiter whose caller gave up. Still queued: take it out of the queue,
     * the slot count is untouched (a queued waiter was never counted). Already
     * granted and merely cooling down: the slot is HIS, so it is passed on
     * exactly as a release() would — never dropped on the floor.
     */
    private cancel;
}
/**
 * Abort the current turn as soon as the client hangs up. Without this the
 * upstream keeps generating into a socket nobody reads — 30s+ of wasted work,
 * a leased DevEco queue slot, and (with the concurrency gate) every later
 * request queued behind it. Listeners live on the per-request `res`, so they
 * are collected with it.
 */
export declare function abortOnClientClose(res: http.ServerResponse): AbortController;
/**
 * A stable per-conversation key.
 *
 * Neither the Anthropic nor the OpenAI wire format carries a session id, but a
 * conversation's opening user message never changes as it grows — so by default
 * we hash only that first user message. This keeps the Chat-Id stable even when
 * Claude Code's system prompt contains volatile content (date, cwd, etc.),
 * which previously minted a new DevEco session every turn and hit the upstream
 * "New session request rate exceeded" 403.
 *
 * Set DEVECO_SESSION_KEY_MODE=system-first to restore the old behaviour
 * (system + first message) if you need system prompts to separate sessions.
 */
export declare function conversationKey(body: unknown): string;
/** Read an explicit conversation/session id from request headers, if present. */
export declare function sessionKeyFromHeaders(headers: Record<string, string | string[] | undefined>): string | null;
export declare class DevEcoProxy {
    private readonly port;
    private readonly hostname;
    private server;
    private session;
    private readonly loginService;
    private readonly tokenStore;
    private readonly sessionChatIdMap;
    private pendingLogin;
    private refreshPromise;
    private lastRefreshFailedAt;
    private static readonly REFRESH_COOLDOWN_MS;
    private lastLoginTriggeredAt;
    private static readonly LOGIN_TRIGGER_COOLDOWN_MS;
    private readonly gate;
    constructor(opts?: ProxyOptions);
    start(): Promise<void>;
    stop(): Promise<void>;
    getPort(): number;
    /**
     * An explicit session id supplied by the client, if any. This is more stable
     * than the system+first-message heuristic and lets callers pin a DevEco
     * conversation across requests whose system prompt changes.
     */
    private sessionKeyFromRequest;
    /**
     * The Chat-Id this conversation is pinned to, minted on first sight.
     *
     * DevEco keys server-side turn state on (Session-Id, Chat-Id); a fresh id per
     * request makes every turn look like a brand-new chat.
     */
    private chatIdFor;
    /**
     * Release the server-side queue slot this turn held. Resolves once DevEco
     * confirms the release, or after `EXIT_QUEUE_GRACE_MS` when the call wedges
     * (the retry chain then finishes in the background) — callers await it before
     * handing the concurrency slot to the next turn. Never rejects: this runs on
     * the slot-release path, where a throw would leak the slot.
     */
    private exitQueue;
    private buildDevEcoHeaders;
    private tryRestoreSession;
    /**
     * Start a browser login, or join the one already running, and return the URL
     * to visit. Resolves as soon as the URL exists — the actual sign-in completes
     * in the background and installs the session when it lands.
     */
    private beginLogin;
    /**
     * Refresh the access token, deduped across concurrent callers and gated by a
     * cooldown after a recent failure. Returns new tokens, or null on failure.
     */
    private refreshAccessToken;
    /**
     * Ensure we have a non-expired access token; refresh as needed.
     *
     * With `allowLogin` (default) a missing credential starts a browser login and
     * throws with the login URL. With `allowLogin = false` callers that just want
     * to read something (e.g. the model list) get an empty token back instead of
     * a browser popup.
     */
    private ensureToken;
    private handle;
    /**
     * Region gate (see region-policy.ts): the service is offered in Mainland
     * China only, and the upstream client refuses a European timezone before
     * anything else happens. Answering here stops a blocked request from kicking
     * off a login or a token refresh and gives a readable reason instead of an
     * opaque upstream failure. `withAccount` adds the account-region check, which
     * needs a session and therefore runs after the token exists.
     *
     * Returns true when the request was answered and the caller must stop.
     */
    private refuseOutsideRegion;
    /**
     * Refuse the turn while the account has not passed HUAWEI real-name
     * verification. Only consulted for an unverified account (see
     * access-gate.ts), and the check may rotate the token pair — the session is
     * kept in step when it does.
     */
    private realNameRefusal;
    private forwardChat;
    private forwardAnthropic;
    /**
     * Normalize DevEco's over-limit responses before they reach the client:
     * context overflow becomes the standard `context_length_exceeded` code so
     * automatic compaction can run, and other explicit over-limit errors get a
     * hint naming the channel limit. `clone()` keeps the original response intact
     * for every other error, so the hot path is unaffected.
     */
    private annotateLimitError;
    /**
     * Rewrite DevEco's non-standard gateway failures (invalid model, queue full,
     * credit exhaustion) into the error shapes OpenAI-compatible clients expect.
     * Only JSON error responses are inspected; a clone keeps unrelated responses
     * untouched.
     */
    private normalizeUpstreamError;
    private pipeResponse;
    private readBody;
    private json;
}
export declare function runProxy(opts?: ProxyOptions): Promise<DevEcoProxy>;
export { DEVECO_BASE_URL, DEVECO_DEFAULTS };
