/**
 * Which load errors replace the page with the error view. Pure (no React
 * Native import) so it runs under `node --test`.
 */

/**
 * iOS reports a navigation it cancelled itself (one the app refused, a
 * download, a new navigation before the end of the previous one) as an
 * error: none of them is a page that failed.
 */
const IOS_NOT_FAILURES: ReadonlySet<number> = new Set([
  // NSURLErrorCancelled
  -999,
  // WebKitErrorFrameLoadInterruptedByPolicyChange
  102,
  // WebKitErrorPlugInWillHandleLoad
  204,
]);

export function isPageFailure(
  platform: "ios" | "android",
  error: { code: number; description?: string; domain?: string },
): boolean {
  if (platform === "ios") return !IOS_NOT_FAILURES.has(error.code);
  return !/ERR_ABORTED|ERR_BLOCKED_BY_CLIENT/.test(error.description ?? "");
}
