export declare const COUNTRY_REGION_FILE = "country.region.xml";
/** `DEVECO_COUNTRY_REGION_DIR` is a test seam; production uses the fixed path. */
export declare function countryRegionDir(): string;
export declare function countryRegionFilePath(dir?: string): string;
/** Render the IntelliJ-style document DevEco Studio reads; null for a value
 * that is not a two-letter ASCII country code. */
export declare function renderCountryRegionXml(countryCode: string): string | null;
/**
 * Persist `countryCode`. A temp sibling is renamed over the target so a reader
 * never sees a half-written document; an invalid code returns false without
 * touching the disk, and an I/O failure is thrown for the caller to log.
 */
export declare function saveCountryRegion(countryCode: string, dir?: string): Promise<boolean>;
