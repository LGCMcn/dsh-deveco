export declare const MAINLAND_CHINA_ONLY_MESSAGE = "DevEco Code is currently only available in Mainland China.";
export declare const CHINA_ACCOUNT_ONLY_MESSAGE = "DevEco Code currently only supports China-region accounts.";
export declare function isEuropeanTimezone(timezone: string): boolean;
/** The machine's timezone, or undefined when the runtime cannot say. */
export declare function currentTimezone(): string | undefined;
/** Whether this machine sits outside the region the service is offered in. An
 * unknown timezone is not treated as a violation. */
export declare function regionBlocked(): boolean;
