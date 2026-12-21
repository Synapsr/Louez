import { auth } from "@/lib/auth";
import { getMarketplaceListingUrl } from "@/lib/marketplace-listing-url.server";
import { nativeSessionKey } from "@/lib/native/session-key.server";
import { SIGNED_OUT_SESSION, type NativeSessionSummary } from "@/lib/native/session-summary";
import { getCurrentStore } from "@/lib/store-context";
import { getStorefrontUrl } from "@/lib/storefront-url";
import { REEENT_SIGNUP_ORIGIN } from "@/lib/utils/signup-origin";
import { resolveStoreShareUrl } from "@/lib/util.store-share-url";

/**
 * The session the app follows (protocol.ts `page`): it closes its tabs when
 * nobody is signed in, and reloads them when the user or the store changed.
 * Read once per document; the dashboard's own pages say it again as the
 * store changes (components/native/native-dashboard-bridge.tsx).
 *
 * Null when it could not be read (a brief database error): never "signed
 * out", which would close the app's tabs. The page then says nothing of the
 * session and the app keeps what it knows.
 */
export async function getNativeSessionSummary(): Promise<NativeSessionSummary | null> {
  try {
    const session = await auth();
    const userId = session?.user?.id;
    if (!session || !userId) return SIGNED_OUT_SESSION;
    const store = await getCurrentStore();
    const isFromReeent = store?.signupOrigin === REEENT_SIGNUP_ORIGIN;
    return {
      signedIn: true,
      userId,
      sessionKey: nativeSessionKey(session.sessionId),
      storeId: store?.id ?? null,
      storeUrl: store
        ? resolveStoreShareUrl({
            isFromReeent,
            listingUrl: isFromReeent ? await getMarketplaceListingUrl(store.id) : null,
            storefrontUrl: getStorefrontUrl(store.slug),
          })
        : null,
    };
  } catch {
    // A failed lookup never breaks the page: the next document says it again.
    return null;
  }
}
