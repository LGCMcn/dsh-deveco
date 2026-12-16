export interface TokenStore {
    /** Save the jwtToken. Returns false on failure (logged, not thrown). */
    save(jwtToken: string): Promise<boolean>;
    /** Load the jwtToken, or null if absent/corrupt. */
    load(): Promise<string | null>;
    /** Remove the stored jwtToken. */
    clear(): Promise<void>;
}
export declare function defaultTokenFilePath(): string;
/**
 * Where pre-fix releases wrote the token when XDG_CONFIG_HOME pointed at the
 * base directory (the bundled systemd unit does exactly that).
 */
export declare function legacyTokenFilePath(): string;
export declare class JsonTokenStore implements TokenStore {
    private readonly filePath;
    private readonly legacyFilePath;
    constructor(filePath?: string, legacyFilePath?: string);
    save(jwtToken: string): Promise<boolean>;
    load(): Promise<string | null>;
    private removeLegacyCopy;
    private readTokenFile;
    private clearFile;
    clear(): Promise<void>;
}
