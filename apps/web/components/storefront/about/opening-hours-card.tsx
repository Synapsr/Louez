import { getLocale, getTranslations } from "next-intl/server";

import type { BusinessHours } from "@louez/types";
import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";
import { cn } from "@louez/utils";

import { StoreStatusBadge } from "@/components/storefront/store-status-badge";
import { SectionHeader } from "@/components/storefront/ui/section-header";
import { formatStoreDate } from "@/lib/utils/store-date";
import {
  buildOpeningHoursRows,
  buildOpeningHoursTabs,
  getUpcomingClosures,
} from "@/lib/utils/util.opening-hours";
import { getStoreStatus } from "@/lib/utils/util.store-status";

import { OpeningHoursTabs } from "./opening-hours-tabs";

interface OpeningHoursCardProps {
  businessHours: BusinessHours | undefined;
  timezone: string | undefined;
}

/** Opening hours as a Monday-first table (or seasonal tabs), today's status on top, exceptional closures below. */
export const OpeningHoursCard = async ({ businessHours, timezone }: OpeningHoursCardProps) => {
  const [t, locale] = await Promise.all([getTranslations("storefront.about"), getLocale()]);
  const seasonalTabs = buildOpeningHoursTabs(businessHours, locale, timezone);
  const rows = seasonalTabs ? [] : buildOpeningHoursRows(businessHours, locale);
  const closures = getUpcomingClosures(businessHours?.closurePeriods);

  return (
    <section aria-labelledby="about-hours" className="flex flex-col gap-xl">
      <SectionHeader
        id="about-hours"
        level="h2"
        title={t("hoursTitle")}
        action={
          <StoreStatusBadge
            businessHours={businessHours}
            timezone={timezone}
            initialStatus={getStoreStatus(businessHours, timezone)}
          />
        }
        className="mb-zero"
      />
      {seasonalTabs ? (
        <OpeningHoursTabs defaultTabId={seasonalTabs.defaultTabId} tabs={seasonalTabs.tabs} />
      ) : rows.length === 0 ? (
        <p className="text-body-m text-muted-foreground">{t("noHours")}</p>
      ) : (
        <DescriptionList className="gap-zero divide-y divide-border corner-xl bg-muted px-xl sm:px-xxl">
          {rows.map((row) => (
            <DescriptionItem key={row.days} className="items-start py-l">
              <DescriptionTerm className="font-medium capitalize text-foreground">
                {row.days}
              </DescriptionTerm>
              <DescriptionDetails
                className={cn("flex flex-col items-end", !row.isOpen && "text-foreground/60")}
              >
                {row.isOpen
                  ? row.ranges.map((range) => <span key={range}>{range}</span>)
                  : t("closed")}
              </DescriptionDetails>
            </DescriptionItem>
          ))}
        </DescriptionList>
      )}
      {closures.length > 0 ? (
        <div className="flex flex-col gap-xs text-body-m">
          <p className="font-medium">{t("closuresTitle")}</p>
          <ul className="flex flex-col gap-xxs text-muted-foreground">
            {closures.map((closure) => (
              <li key={closure.id}>
                {closure.name} ·{" "}
                {closure.startDate === closure.endDate
                  ? formatStoreDate(new Date(closure.startDate), timezone, "d MMM", locale)
                  : `${formatStoreDate(new Date(closure.startDate), timezone, "d MMM", locale)} – ${formatStoreDate(new Date(closure.endDate), timezone, "d MMM", locale)}`}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
};
