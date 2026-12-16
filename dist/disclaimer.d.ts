export declare const DISCLAIMER_VERSION = 1;
export declare const DISCLAIMER_RECORD_KEY = "dsh-deveco/disclaimer";
export type DisclaimerLocale = "zh" | "en";
export interface DisclaimerSection {
    heading: string;
    body: string;
}
export interface DisclaimerText {
    title: string;
    intro: string;
    sections: DisclaimerSection[];
    footer: string;
}
export declare const DISCLAIMER_TEXTS: Record<DisclaimerLocale, DisclaimerText>;
export declare const DISCLAIMER_HASH: string;
export interface DisclaimerState {
    accepted: boolean;
    version: number;
    hash: string;
    acceptedAt?: string;
    locale?: DisclaimerLocale;
    texts: Record<DisclaimerLocale, DisclaimerText>;
}
export interface DisclaimerConsentCheck {
    valid: boolean;
    acceptedAt?: string;
    locale?: DisclaimerLocale;
}
export interface DisclaimerCredentialStore {
    readRecord?(key: string): Promise<unknown>;
    modifyRecord?(key: string, mutate: (current: unknown) => Promise<unknown> | unknown): Promise<unknown>;
    deleteRecord?(key: string): Promise<void>;
}
export interface DisclaimerServiceDependencies {
    getCredentials: () => DisclaimerCredentialStore | undefined;
    activateRuntime: () => Promise<void> | void;
    disablePlugin: () => Promise<void> | void;
    now?: () => Date;
    log?: (message: string) => void;
}
export interface DisclaimerAcknowledgement {
    /** The text hash the user actually read, from the preceding state read. */
    hash: string;
    /** True only after the reader reached the end of the disclaimer. */
    readToEnd: boolean;
    /** True only after the explicit agreement checkbox was ticked. */
    acknowledged: boolean;
}
export interface DisclaimerService {
    state: () => Promise<DisclaimerState>;
    accept: (locale: DisclaimerLocale, confirmation: DisclaimerAcknowledgement) => Promise<DisclaimerState>;
    decline: () => Promise<{
        disabling: boolean;
    }>;
}
/**
 * Read, save, and revoke first-use consent. The grant record is kept in DSH's
 * credential store; it contains no secret, only the disclaimer version, its
 * text hash, the acceptance timestamp, and the locale the user read.
 */
export declare function createDisclaimerService(deps: DisclaimerServiceDependencies): DisclaimerService;
/**
 * Validate the durable grant record created by "Agree and enable". A record
 * from an older disclaimer version, or one with a different text hash, is not
 * valid and forces the modal to appear again.
 */
export declare function validateDisclaimerRecord(record: unknown): DisclaimerConsentCheck;
