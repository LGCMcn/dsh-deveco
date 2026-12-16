export declare function describeUpstreamLimitError(status: number, bodyText: string, model?: string): string | null;
/** Append the hint to the upstream error message, preserving the rest of the
 * payload (OpenAI and Anthropic error bodies both carry `error.message`). */
export declare function appendLimitHint(bodyText: string, hint: string): string;
