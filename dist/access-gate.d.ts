export declare const REAL_NAME_REQUIRED_MESSAGE = "Complete HUAWEI real-name authentication and retry in 30 seconds.";
export declare const REAL_NAME_UNVERIFIED_MESSAGE = "Unable to verify HUAWEI real-name status. Check your network and retry in 30 seconds.";
/** Reset for tests. */
export declare function resetRealNameCache(): void;
/**
 * Returns null when access may proceed, otherwise the message to refuse with.
 * `verify` is expected to hit the auth server and resolve to true (verified),
 * false (not verified) or null (could not tell).
 */
export declare function checkRealNameGate(input: {
    userId: string;
    accessToken: string;
    verify: () => Promise<boolean | null>;
}): Promise<string | null>;
