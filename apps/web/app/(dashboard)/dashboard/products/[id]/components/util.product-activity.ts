import type { ProductUnitActivityItem } from "@louez/api/services";

export interface GroupedActivityItem {
  event: ProductUnitActivityItem;
  identifiers: string[];
}

const getReservationGroupKey = (event: ProductUnitActivityItem): string | null => {
  const reservationId = event.payload?.reservationId;
  if (typeof reservationId !== "string") {
    return null;
  }
  if (event.type === "assigned" || event.type === "unassigned") {
    return `${event.type}:${reservationId}`;
  }
  // The units one partial return gave back, or one undo, share its time.
  if (event.type === "returned" || event.type === "return_cancelled") {
    const returnedAt = event.payload?.returnedAt;
    return typeof returnedAt === "string" ? `${event.type}:${reservationId}:${returnedAt}` : null;
  }
  return null;
};

export const groupReservationActivity = (
  activity: ProductUnitActivityItem[],
): GroupedActivityItem[] => {
  const groups: GroupedActivityItem[] = [];
  const groupIndexByKey = new Map<string, number>();

  for (const event of activity) {
    const groupKey = getReservationGroupKey(event);
    const identifier = event.identifierSnapshot;
    const groupIndex = groupKey ? groupIndexByKey.get(groupKey) : undefined;

    if (groupIndex !== undefined) {
      const group = groups[groupIndex];
      if (group && identifier && !group.identifiers.includes(identifier)) {
        group.identifiers.push(identifier);
      }
      continue;
    }

    groups.push({
      event,
      identifiers: identifier ? [identifier] : [],
    });

    if (groupKey) {
      groupIndexByKey.set(groupKey, groups.length - 1);
    }
  }

  return groups;
};

/** The reservation a unit's partial return, or its undo, belongs to; null for any other event. */
export const returnEventReservationId = (event: {
  type: string;
  payload: Record<string, unknown> | null;
}): string | null => {
  if (event.type !== "returned" && event.type !== "return_cancelled") return null;
  const reservationId = event.payload?.reservationId;
  return typeof reservationId === "string" ? reservationId : null;
};
