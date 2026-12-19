/** Who is signed in, as the `page` shell signal reports it (protocol.ts). */
export interface NativeSessionSummary {
  signedIn: boolean;
  userId: string | null;
  /**
   * Changes with the sign-in session (a hash of its id, never its token): the
   * phone's push registration ends with the session, so a new one registers
   * again. Kept by the page, never sent to the app.
   */
  sessionKey: string | null;
  storeId: string | null;
  /** The store's public address, for « Partager ma boutique » in the app's Create sheet. */
  storeUrl: string | null;
}

export const SIGNED_OUT_SESSION: NativeSessionSummary = Object.freeze({
  signedIn: false,
  userId: null,
  sessionKey: null,
  storeId: null,
  storeUrl: null,
});

/** The summary's identity, for comparing two of them. */
export const nativeSessionFingerprint = (session: NativeSessionSummary): string =>
  JSON.stringify([
    session.signedIn,
    session.userId,
    session.sessionKey,
    session.storeId,
    session.storeUrl,
  ]);
