import { auth } from "@/lib/auth";
import { SIGNED_OUT_SESSION, type NativeSessionSummary } from "@/lib/native/session-summary";
import { getCurrentStore } from "@/lib/store-context";
import { getStorefrontUrl } from "@/lib/storefront-url";

/**
 * The session the app follows (protocol.ts `page`): it closes its tabs when
 * nobody is signed in, and reloads them when the user or the store changed.
 * Read once per document; sign-in, sign-out and store switches reload it.
 */
export async function getNativeSessionSummary(): Promise<NativeSessionSummary> {
  try {
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId) return SIGNED_OUT_SESSION;
    const store = await getCurrentStore();
    return {
      signedIn: true,
      userId,
      storeId: store?.id ?? null,
      storeUrl: store ? getStorefrontUrl(store.slug) : null,
    };
  } catch {
    // A failed lookup never breaks the page: the next document says it again.
    return SIGNED_OUT_SESSION;
  }
}
