/**
 * Returns null when the error is not network related, or already carries a
 * user-facing message, so callers keep the original text.
 */
export declare function describeNetworkError(err: unknown, url?: string): string | null;
