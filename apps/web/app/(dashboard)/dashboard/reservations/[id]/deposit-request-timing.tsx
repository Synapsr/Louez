"use client";

import { useState } from "react";

import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@louez/ui";
import { InfoCircleIcon } from "@louez/ui/icons";

import { useStoreTimezone } from "@/contexts/store-context";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { depositHoldBestFrom } from "@/lib/reservations/util.customer-deposit";
import { formatStoreDate } from "@/lib/utils/store-date";

interface DepositRequestTimingProps {
  startDate: Date;
  endDate: Date;
}

/** A card held too early is free again before the rental: when to ask for it. */
export const DepositRequestTiming = ({ startDate, endDate }: DepositRequestTimingProps) => {
  const t = useTranslations("dashboard.reservations.requestPaymentModal.types.deposit");
  const timezone = useStoreTimezone();
  const { intl: formatLocale } = useFormatLocale();
  const [now] = useState(() => new Date());
  const from = depositHoldBestFrom({ startDate, endDate, now });
  if (!from) return null;

  return (
    <Alert variant="info">
      <InfoCircleIcon />
      <AlertDescription>
        {t("timing", { date: formatStoreDate(from, timezone, "MEDIUM_DATE", formatLocale) })}
      </AlertDescription>
    </Alert>
  );
};
