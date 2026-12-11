"use client";

import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";

import type { ReservationStatus } from "@/app/(dashboard)/dashboard/reservations/reservations-types";
import { STATUS_CONFIG } from "@/app/(dashboard)/dashboard/reservations/reservations-utils";

interface ReservationStatusBadgeProps {
  status: ReservationStatus;
  /** The status's name, when the caller translates it from another namespace. */
  label?: string;
  className?: string;
}

/**
 * A reservation's status, the same badge in every list, card and header. No
 * icon: in the back office a status badge draws its dot and hides its svg.
 */
export const ReservationStatusBadge = ({
  status,
  label,
  className,
}: ReservationStatusBadgeProps) => {
  const t = useTranslations("dashboard.reservations");
  return (
    <Badge variant={STATUS_CONFIG[status].badgeVariant} className={className}>
      {label ?? t(`status.${status}`)}
    </Badge>
  );
};
