"use client";

import { useFormatter, useTranslations } from "next-intl";

import { Badge } from "@louez/ui";

import { cn } from "@/lib/utils";

/*
 * Every notification marker of the dashboard is the notification `Badge`
 * (`size="count"`, `variant="notification"`, Outremer): requests waiting, AI
 * credits running out, the bell. A small pill with white figures, or its
 * `dot`, no ring around it.
 */

/**
 * The parent's badge, shrunk to fit a sub-row: the AI wallet keeps showing its
 * balance (and its warning) now that it hangs under the assistant.
 */
export const NavSubItemBadge = ({
  alert,
  badgeCount,
}: {
  alert?: boolean;
  badgeCount?: number;
}) => {
  const t = useTranslations("dashboard.sidebar");
  const format = useFormatter();

  if (badgeCount == null && !alert) {
    return null;
  }

  // Nothing to count: the AI credits run low, the marker's dot says so.
  if (badgeCount == null) {
    return (
      <Badge dot size="count" variant="notification" className="ml-auto">
        {t("aiCreditsLow")}
      </Badge>
    );
  }

  return (
    <span
      className={cn(
        "ml-auto inline-flex h-5 min-w-5 shrink-0 items-center justify-center corner-full",
        "px-s",
        "text-body-s leading-none font-heavy tabular-nums",
        alert
          ? /* A balance, not a count: the marker's colour as a wash, its
               figure in the info ink. */
            "bg-info/10 text-info-ink"
          : "bg-accent text-muted-foreground",
      )}
    >
      {/* Under 10 the decimal is kept: 0.7 credit is not "0". */}
      {format.number(badgeCount < 10 ? Math.floor(badgeCount * 10) / 10 : Math.floor(badgeCount), {
        maximumFractionDigits: 1,
        useGrouping: false,
      })}
      {alert && <span className="sr-only">{t("aiCreditsLow")}</span>}
    </span>
  );
};
