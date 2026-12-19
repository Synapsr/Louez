import { isNativeAppRequest } from "./app-context.server";
import { NATIVE_PURCHASE_REFUSED_ERROR } from "./purchases";

/**
 * The refusal of a server action that starts a purchase, when the request
 * comes from the Louez app (its user agent or its marker cookie); null in a
 * browser. Procedures refuse through the API's own policy
 * (packages/api platform/native-app-policy.ts); this is for server actions.
 */
export async function refuseInNativeApp(): Promise<{
  error: typeof NATIVE_PURCHASE_REFUSED_ERROR;
} | null> {
  return (await isNativeAppRequest()) ? { error: NATIVE_PURCHASE_REFUSED_ERROR } : null;
}
