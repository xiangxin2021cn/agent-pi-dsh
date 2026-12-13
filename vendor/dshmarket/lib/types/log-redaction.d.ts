/** Mask only this user's home prefix, leaving the rest of each path intact. */
export declare function redactHomePaths(text: string): string;
/**
 * Mask URL userinfo credentials, API tokens, bearer headers, and keyword
 * secrets while leaving line breaks intact so both single-line event logs
 * and multi-line process logs can share one redaction pipeline.
 */
export declare function redactCredentials(text: string): string;
