"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";
import { cn } from "@louez/utils";

import type { ConversationOutcome } from "@/components/dashboard/util.advisor-conversation";

interface AdvisorConversationOutcomeProps {
  outcome: ConversationOutcome;
  reservationId: string | null;
  reservationNumber: string | null;
  /** Hide the reservation link where a full "View reservation" button already exists. */
  showReservationLink?: boolean;
  className?: string;
}

/** "Converted" + reservation link, "Validated" + "no reservation", or "Not converted". */
export const AdvisorConversationOutcome = ({
  outcome,
  reservationId,
  reservationNumber,
  showReservationLink = true,
  className,
}: AdvisorConversationOutcomeProps) => {
  const t = useTranslations("dashboard.settings.aiAdvisor.conversations");

  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-m gap-y-xs", className)}>
      {outcome === "converted" ? (
        <>
          <Badge variant="success">{t("statusConverted")}</Badge>
          {showReservationLink &&
            reservationId && (
              // Above the row's stretched link: its own tab stop and click target.
              <Link
                href={`/dashboard/reservations/${reservationId}`}
                onClick={(event) => event.stopPropagation()}
                className="text-primary focus-visible:ring-ring relative z-10 corner-s text-body-m font-medium hover:underline focus-visible:ring-2 focus-visible:outline-none"
              >
                {reservationNumber || t("viewReservation")}
              </Link>
            )}
        </>
      ) : outcome === "validated" ? (
        <>
          <Badge variant="info">{t("statusValidated")}</Badge>
          <span className="text-muted-foreground text-body-s">{t("noReservation")}</span>
        </>
      ) : (
        <Badge variant="outline">{t("statusNotConverted")}</Badge>
      )}
    </span>
  );
};
