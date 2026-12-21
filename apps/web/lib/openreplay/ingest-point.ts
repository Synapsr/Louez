/**
 * Where the browser sends OpenReplay's requests: the page's own origin, which
 * forwards them to the configured ingest point (app/api/openreplay). A blocker
 * that drops third-party trackers leaves same-origin requests alone, and the
 * page's policy only has to allow its own origin.
 */
export const openReplayProxyPath = "/api/openreplay";

export interface OpenReplayIngestPoint {
  /** e.g. `https://replay.example.com`. */
  origin: string;
  hostname: string;
  /** The path the tracker's endpoints follow, without a trailing slash: `/ingest`, or empty. */
  basePath: string;
}

/**
 * The configured `NEXT_PUBLIC_OPENREPLAY_INGEST_POINT`, when requests can be
 * forwarded to it: an http(s) URL without credentials, query or fragment.
 * Null when unset or unusable, and OpenReplay then stays off.
 */
export const parseOpenReplayIngestPoint = (
  value: string | undefined,
): OpenReplayIngestPoint | null => {
  let url: URL;
  try {
    // Not URL.canParse: this also runs in browsers that lack it.
    url = new URL(value ?? "");
  } catch {
    return null;
  }

  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    return null;
  }

  return {
    origin: url.origin,
    hostname: url.hostname,
    basePath: url.pathname.replace(/\/+$/, ""),
  };
};
