import {
  deliveryFeeHistorySchema,
  type DeliveryFeeHistory,
} from "@louez/api/contracts/reservation-delivery-fee";

/** What a “modified” event did to the delivery fee; null for one that left it as it was. */
export const deliveryFeeActivityView = (
  activityType: string,
  metadata: Record<string, unknown> | null,
): DeliveryFeeHistory | null => {
  if (activityType !== "modified") return null;
  const history = deliveryFeeHistorySchema.safeParse(metadata?.deliveryFee);
  return history.success ? history.data : null;
};
