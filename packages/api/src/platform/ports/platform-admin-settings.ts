import type { UpdatePlatformAdminSettingsInput } from "../../contracts/platform-admin-settings";
import type { ActorStore } from "../procedures";

/**
 * What platform staff set on a store (its trial, discount, billing mode, own
 * pricing, free reservations), written by the app's billing (apps/web
 * lib/billing, lib/stripe). Throws `platformAdminSettingsErrors`.
 */
export interface PlatformAdminSettingsPort {
  update: (
    store: Pick<ActorStore, "id" | "stripeCouponId" | "discountPercent" | "discountDurationMonths">,
    input: UpdatePlatformAdminSettingsInput,
  ) => Promise<void>;
}
