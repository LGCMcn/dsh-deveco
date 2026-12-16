import { type TokenStore } from "./token-store.js";
import { ACCESS_TOKEN_EXPIRES_MS, type LoginConfig } from "./config.js";
export declare class LoginCancelledError extends Error {
    constructor(message?: string);
}
export declare class UnsupportedRegionError extends Error {
    constructor(message?: string);
}
export interface UserInfo {
    userId: string;
    userName: string;
    accessToken: string;
    refreshToken: string;
    jwtToken: string;
    countryCode: string;
    language: string;
    isRealName: boolean;
}
/**
 * DevEco has shipped both `realName: true` (boolean, current) and the string
 * form "true"/"false" — normalise either to a boolean.
 */
export declare function parseRealName(value: unknown): boolean;
export interface LoginResult {
    success: boolean;
    cancelled?: boolean;
    unsupportedRegion?: boolean;
    userInfo?: UserInfo;
    jwtToken?: string;
    error?: string;
}
interface JwtPayload {
    userId: string;
    userName: string;
    exp?: number;
    iat?: number;
    nationalCode?: string;
    isRealName?: boolean;
}
export interface RefreshResult {
    accessToken: string;
    refreshToken: string;
    /** Real-name status as of this refresh. The gate only asks for it when the
     * cached status says "not verified", and a verified account never needs it. */
    isRealName?: boolean;
}
/** A login in progress: the URL to visit, and the eventual outcome. */
export interface StartedLogin {
    url: string;
    result: Promise<LoginResult>;
}
/**
 * Build the command that opens a URL in the default browser.
 *
 * Windows must go through cmd's `start`, which parses the command line itself:
 * the login URL's `&` query separators would be read as command separators
 * unless the URL stays double-quoted (node only auto-quotes arguments
 * containing spaces, tabs or quotes — never `&`). macOS/Linux take the URL as
 * a single argv with no shell in the way.
 *
 * Exported so the quoting can be tested off-Windows.
 */
export declare function browserOpenCommand(platform: NodeJS.Platform, url: string): {
    command: string;
    args: string[];
    shell: boolean;
};
/** Decode the JWT payload (no signature verification — DevEco issues these). */
export declare function parseJwt(token: string): JwtPayload;
/**
 * Rebuild the signed-in identity from the stored jwtToken plus a fresh token
 * pair. A headless refresh returns only tokens — never a profile — so a session
 * restored at startup would otherwise report `logged_in` with a null user.
 *
 * Identity fields come straight out of the jwtToken payload; `language` is
 * fixed the same way the interactive login fixes it. Returns null for an
 * unparseable token rather than throwing, since this is only display data.
 */
export declare function userInfoFromJwt(jwtToken: string, tokens: RefreshResult): UserInfo | null;
export interface LoginServiceHandle {
    login(): Promise<LoginResult>;
    startLogin(opts?: {
        openBrowser?: boolean;
    }): Promise<StartedLogin>;
    refreshToken(jwtToken: string): Promise<RefreshResult | null>;
    logout(): Promise<void>;
    isLoggedIn(): Promise<boolean>;
    getUserInfo(): UserInfo | null;
    cancel(): void;
}
export declare function createLoginService(tokenStore: TokenStore, config?: Partial<LoginConfig>): LoginServiceHandle;
export { ACCESS_TOKEN_EXPIRES_MS };
