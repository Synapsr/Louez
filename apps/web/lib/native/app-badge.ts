import { z } from "zod";

/** The signed-in user's pending requests over every store they belong to (`GET`). */
export const NATIVE_APP_BADGE_ENDPOINT = "/api/native/app-badge";

export const nativeAppBadgeSchema = z.object({
  pendingReservations: z.number().int().min(0),
});
export type NativeAppBadge = z.infer<typeof nativeAppBadgeSchema>;
