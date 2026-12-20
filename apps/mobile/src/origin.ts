/**
 * Validates the backend origin embedded by app.config.ts at build time.
 * Pure (no React Native import) so it runs under `node --test`.
 */
import { parseUrl } from "./url";

/** Local runs (no EAS profile) and dev client profiles from eas.json. */
export const LOCAL_HTTP_PROFILES: ReadonlySet<string> = new Set([
  "local",
  "development",
  "development-simulator",
]);

const LOCAL_HTTP_HOSTS: ReadonlySet<string> = new Set(["localhost", "127.0.0.1"]);

export function readBackendOrigin(
  raw: unknown,
  options: { dev: boolean; buildProfile: unknown },
): string {
  const parsed = typeof raw === "string" ? parseUrl(raw) : null;
  if (!parsed || !parsed.host || parsed.path !== "/" || parsed.rest) {
    throw new Error("The app config has no valid backendOrigin");
  }
  const allowLocalHttp =
    options.dev ||
    (typeof options.buildProfile === "string" && LOCAL_HTTP_PROFILES.has(options.buildProfile));
  // Plain http only for a local or development build against a loopback server.
  if (
    parsed.scheme !== "https" &&
    !(allowLocalHttp && parsed.scheme === "http" && LOCAL_HTTP_HOSTS.has(parsed.hostname))
  ) {
    throw new Error("backendOrigin must use https");
  }
  return parsed.origin;
}
