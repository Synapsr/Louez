"use client";

import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { getDetailedDuration } from "@/lib/utils/duration";
import { formatStoreDate } from "@/lib/utils/store-date";

const TimelineDot = ({ delayed = false }: { delayed?: boolean }) => (
  <div className="relative h-2 w-2 shrink-0">
    <span
      className={
        delayed
          ? "bg-primary timeline-dot-pulse absolute inset-0 corner-full [animation-delay:1.2s]"
          : "bg-primary timeline-dot-pulse absolute inset-0 corner-full"
      }
    />
    <span className="bg-primary ring-primary/15 relative block h-2 w-2 corner-full ring-[3px]" />
  </div>
);

/**
 * A rental's period read at a glance, the same wherever it shows (creating,
 * editing, reading a reservation): the start on the left, the end on the
 * right, the length on the line between them.
 */
export const RentalPeriodTimeline = ({
  startDate,
  endDate,
  timezone,
}: {
  startDate: Date;
  endDate: Date;
  timezone: string | null | undefined;
}) => {
  const tCommon = useTranslations("common");
  const { intl: formatLocale } = useFormatLocale();
  const tz = timezone ?? undefined;
  const duration = getDetailedDuration(startDate, endDate);
  const durationLabel =
    [
      duration.days > 0 && `${duration.days} ${tCommon("dayUnit", { count: duration.days })}`,
      duration.hours > 0 && `${duration.hours}h`,
      duration.minutes > 0 && `${duration.minutes} min`,
    ]
      .filter(Boolean)
      .join(" · ") || "0 min";

  const end = (date: Date, align: "left" | "right") => (
    <div className={align === "right" ? "min-w-0 text-right" : "min-w-0"}>
      <p className="text-body-s font-medium tabular-nums">
        {formatStoreDate(date, tz, "d MMM yyyy", formatLocale)}
      </p>
      <p className="text-muted-foreground text-body-s tabular-nums">
        {formatStoreDate(date, tz, "HH:mm", formatLocale)}
      </p>
    </div>
  );

  return (
    <div className="bg-card relative flex items-center justify-between gap-l corner-l edge-s px-xl py-l sm:gap-xl">
      {end(startDate, "left")}

      {/* Room for « 3 jours · 23h » on one line: at max-w-20 the pill broke
          before its separator (« 3 jours / · 23h ») with the row half empty. */}
      <Badge
        variant="secondary"
        className="max-w-28 whitespace-normal text-center text-balance tabular-nums sm:hidden"
      >
        {durationLabel}
      </Badge>

      <div className="relative hidden h-3 flex-1 items-center justify-between sm:flex">
        <div className="timeline-dash-flow absolute inset-x-0 top-1/2 h-px -translate-y-1/2" />
        <TimelineDot />
        <TimelineDot delayed />
        <Badge
          variant="secondary"
          className="absolute top-1/2 left-1/2 max-w-36 -translate-x-1/2 -translate-y-1/2 whitespace-normal text-center text-balance tabular-nums"
        >
          {durationLabel}
        </Badge>
      </div>

      {end(endDate, "right")}
    </div>
  );
};
