import "server-only";

import { createHash } from "node:crypto";

/**
 * The page's name for a sign-in session (`NativeSessionSummary.sessionKey`):
 * stable for the session, different for the next one, and telling nothing of
 * its token.
 */
export function nativeSessionKey(sessionId: string): string {
  return createHash("sha256")
    .update(`louez-native-session:${sessionId}`)
    .digest("hex")
    .slice(0, 24);
}
