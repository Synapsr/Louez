/**
 * Checks the backend origin app.config.ts wrote into the build, again at run
 * time. Pure (no React Native import), so `node --test` runs it.
 */
import { parseUrl } from "./url";

/** Local runs (no EAS profile) and the dev client profiles of eas.json, as in app.config.ts. */
export const LOCAL_HTTP_PROFILES: ReadonlySet<string> = new Set([
  "local",
  "development",
  "development-simulator",
]);

/** A local `next dev` (through `adb reverse` on Android): the only hosts plain http may reach. */
const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(["localhost", "127.0.0.1"]);

/**
 * Whether this build may load plain http: a local or development profile,
 * debug or release (a Release run against a local server). Preview, store
 * and any other profile never, even in a debug run; a config without a
 * profile only in a debug run.
 */
function allowsLocalHttp(options: { dev: boolean; buildProfile: unknown }): boolean {
  if (typeof options.buildProfile === "string") {
    return LOCAL_HTTP_PROFILES.has(options.buildProfile);
  }
  return options.dev;
}

/** The dashboard's origin (`https://app.louez.io`); throws for anything else. */
export function readBackendOrigin(
  raw: unknown,
  options: { dev: boolean; buildProfile: unknown },
): string {
  const parsed = typeof raw === "string" ? parseUrl(raw) : null;
  if (!parsed || !parsed.host || parsed.path !== "/" || parsed.rest) {
    throw new Error("The app config has no valid backendOrigin");
  }
  if (parsed.scheme === "https") return parsed.origin;
  if (parsed.scheme === "http" && LOOPBACK_HOSTS.has(parsed.hostname) && allowsLocalHttp(options)) {
    return parsed.origin;
  }
  throw new Error("backendOrigin must use https");
}
