"use client";

import { useTranslations } from "next-intl";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { getDetailedDuration } from "@/lib/utils/duration";
import { formatStoreDate } from "@/lib/utils/store-date";

const TimelineDot = ({ delayed = false }: { delayed?: boolean }) => (
  <div className="relative h-2 w-2 shrink-0">
    <span
      className={
        delayed
          ? "bg-primary timeline-dot-pulse absolute inset-0 rounded-full [animation-delay:1.2s]"
          : "bg-primary timeline-dot-pulse absolute inset-0 rounded-full"
      }
    />
    <span className="bg-primary ring-primary/15 relative block h-2 w-2 rounded-full ring-[3px]" />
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
      <p className="text-xs font-medium tabular-nums">
        {formatStoreDate(date, tz, "d MMM yyyy", formatLocale)}
      </p>
      <p className="text-muted-foreground text-[11px] tabular-nums">
        {formatStoreDate(date, tz, "HH:mm", formatLocale)}
      </p>
    </div>
  );

  return (
    <div className="bg-card relative flex items-center justify-between gap-3 rounded-xl border px-4 py-3 sm:gap-4">
      {end(startDate, "left")}

      {/* Room for « 3 jours · 23h » on one line: at max-w-20 the pill broke
          before its separator (« 3 jours / · 23h ») with the row half empty. */}
      <span className="bg-card max-w-28 shrink-0 rounded-full border px-2 py-0.5 text-center text-[11px] leading-tight font-semibold text-balance tabular-nums sm:hidden">
        {durationLabel}
      </span>

      <div className="relative hidden h-3 flex-1 items-center justify-between sm:flex">
        <div className="timeline-dash-flow absolute inset-x-0 top-1/2 h-px -translate-y-1/2" />
        <TimelineDot />
        <TimelineDot delayed />
        <span className="bg-card absolute top-1/2 left-1/2 max-w-36 -translate-x-1/2 -translate-y-1/2 rounded-full border px-2 py-0.5 text-center text-[11px] leading-tight font-semibold text-balance tabular-nums">
          {durationLabel}
        </span>
      </div>

      {end(endDate, "right")}
    </div>
  );
};
