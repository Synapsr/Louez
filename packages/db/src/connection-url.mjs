// @ts-check
// This module has no side effects: drizzle.config.ts imports it, and the Docker
// migrator runs it without TypeScript (migration-runner.mjs).

const KEY_RETRIEVAL = "allowPublicKeyRetrieval";

/**
 * The address to give mysql2, from a `DATABASE_URL`.
 *
 * MySQL 8 forgets the passwords it has checked when it restarts. The first login after
 * that sends the whole password: over TLS, or encrypted with a key asked from the server.
 * Since 3.27, mysql2 refuses to ask for that key unless told to, so on a connection
 * without TLS (Docker Compose, a host's private network) an app that worked could no
 * longer log in once MySQL had restarted, and a new installation never could.
 *
 * Nothing proves that the key comes from the server. For a database reached over a
 * network others share, put `ssl={"verifyIdentity":true}` in `DATABASE_URL`: TLS asks
 * for no key, and mysql2 checks the certificate but not the server's name without
 * `verifyIdentity`. An `allowPublicKeyRetrieval` already there is kept; `false` without
 * TLS brings the refusal back.
 *
 * Without an address (a build, a test with no database), there is nothing to change.
 *
 * @template {string | undefined} T
 * @param {T} databaseUrl
 * @returns {T | string}
 */
export function connectionUrl(databaseUrl) {
  if (!databaseUrl) return databaseUrl;
  const url = new URL(databaseUrl);
  if (url.searchParams.has(KEY_RETRIEVAL)) return databaseUrl;
  url.searchParams.set(KEY_RETRIEVAL, "true");
  return url.toString();
}
