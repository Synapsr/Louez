"use client";

import Link from "next/link";

import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";

import {
  Badge,
  Button,
  Drawer,
  DrawerDescription,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
} from "@louez/ui";
import {
  ClockSolidIcon,
  PendingSolidIcon,
  ProductSolidIcon,
  RepeatSolidIcon,
  ReviewSolidIcon,
  SpinnerSolidIcon,
} from "@louez/ui/icons";

import { productsQueries } from "@/lib/queries/products.queries";
import { useStoreTimezone } from "@/contexts/store-context";
import { formatRelativeTime } from "@/lib/utils";
import { formatWrittenDate } from "@/lib/utils/store-date";
import { useFormatLocale } from "@/hooks/use-format-locale";

import type { ProductInventoryUnit } from "../../queries";
import {
  UNIT_EVENT_CONFIG,
  type UnitActivityBadgeVariant,
} from "../product-unit-activity.constants";
import { returnEventReservationId } from "../util.product-activity";

interface UnitHistorySheetProps {
  open: boolean;
  unit: ProductInventoryUnit | null;
  onOpenChange: (open: boolean) => void;
}

const DOWNTIME_STATUS_CONFIG: Record<
  "current" | "upcoming" | "past",
  {
    icon: typeof PendingSolidIcon;
    variant: UnitActivityBadgeVariant;
  }
> = {
  current: { icon: PendingSolidIcon, variant: "pending" },
  upcoming: { icon: ReviewSolidIcon, variant: "review" },
  past: { icon: ClockSolidIcon, variant: "expired" },
};

export const UnitHistorySheet = ({ open, unit, onOpenChange }: UnitHistorySheetProps) => {
  const t = useTranslations("dashboard.inventory.history");
  const tDowntime = useTranslations("dashboard.inventory.downtime");
  const tReasons = useTranslations("dashboard.inventory.downtimeReasons");
  const tErrors = useTranslations("errors");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const { intl: formatLocale } = useFormatLocale();
  const timezone = useStoreTimezone();
  const unitId = unit?.id ?? "";
  const historyQuery = useQuery({
    ...productsQueries.unitHistory(unitId),
    enabled: open && unit !== null,
  });
  const timeline = historyQuery.data?.timeline ?? [];
  const downtimes = historyQuery.data?.downtimes ?? [];
  const hasNoHistory = historyQuery.isSuccess && timeline.length === 0 && downtimes.length === 0;

  return (
    <Drawer position="right" open={open} onOpenChange={onOpenChange}>
      <DrawerPopup variant="inset" className="max-w-xl" showCloseButton>
        <DrawerHeader>
          <DrawerTitle>{t("title")}</DrawerTitle>
          <DrawerDescription>
            {unit ? t("description", { identifier: unit.identifier }) : ""}
          </DrawerDescription>
        </DrawerHeader>

        <DrawerPanel>
          {historyQuery.isPending && open && unit ? (
            <div
              aria-label={t("loading")}
              className="text-muted-foreground flex min-h-32 items-center justify-center"
              role="status"
            >
              <SpinnerSolidIcon className="size-5 animate-spin" />
            </div>
          ) : null}

          {historyQuery.isError ? (
            <div className="flex min-h-32 flex-col items-center justify-center gap-l text-center">
              <p className="text-muted-foreground text-body-m">{tErrors("generic")}</p>
              <Button onClick={() => void historyQuery.refetch()} size="sm" variant="outline">
                <RepeatSolidIcon />
                {tCommon("refresh")}
              </Button>
            </div>
          ) : null}

          {hasNoHistory ? (
            <div className="corner-m edge-s border-dashed p-xxl text-center">
              <ProductSolidIcon className="text-muted-foreground mx-auto size-8" />
              <p className="mt-m text-body-m font-medium">{t("empty")}</p>
            </div>
          ) : null}

          {historyQuery.isSuccess && !hasNoHistory ? (
            <div className="space-y-[calc(var(--space-xxl)*4/3)]">
              <section className="space-y-l">
                <h3 className="text-body-m font-heavy">{t("downtimes.title")}</h3>
                {downtimes.length === 0 ? (
                  <p className="text-muted-foreground text-body-m">{t("downtimes.empty")}</p>
                ) : (
                  <div className="space-y-l">
                    {downtimes.map((downtime) => {
                      const config = DOWNTIME_STATUS_CONFIG[downtime.status];
                      const StatusIcon = config.icon;

                      return (
                        <div
                          key={downtime.id}
                          className="flex items-start gap-l corner-m edge-s p-l text-body-m"
                        >
                          <Badge
                            aria-hidden="true"
                            className="mt-xxs size-6 min-w-0 corner-full p-zero"
                            variant={config.variant}
                          >
                            <StatusIcon />
                          </Badge>
                          <div className="min-w-0 flex-1 space-y-xs">
                            <div className="flex flex-wrap items-start justify-between gap-m">
                              <p className="font-medium">{tReasons(downtime.reason)}</p>
                              <Badge variant={config.variant}>
                                {t(`downtimes.status.${downtime.status}`)}
                              </Badge>
                            </div>
                            <p className="text-muted-foreground">
                              {formatWrittenDate(downtime.startsAt, timezone, "dateTime", formatLocale)} →{" "}
                              {downtime.endsAt
                                ? formatWrittenDate(downtime.endsAt, timezone, "dateTime", formatLocale)
                                : tDowntime("openEnded")}
                            </p>
                            {downtime.note ? (
                              <p className="text-muted-foreground pt-xs">{downtime.note}</p>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <ol className="space-y-xl">
                {timeline.map((entry) => {
                  const config = UNIT_EVENT_CONFIG[entry.type];
                  const Icon = config.icon;
                  const label =
                    entry.kind === "event"
                      ? t(`events.${entry.type}`)
                      : t("events.assignment", {
                          number: entry.reservationNumber,
                        });
                  const actor =
                    entry.kind === "event"
                      ? (entry.actorName ?? t("systemActor"))
                      : (entry.customerName ?? t("unknownCustomer"));
                  const reservationId =
                    entry.kind === "assignment"
                      ? entry.reservationId
                      : returnEventReservationId(entry);

                  return (
                    <li key={`${entry.kind}-${entry.id}`} className="flex gap-l">
                      <Badge
                        aria-hidden="true"
                        className="mt-xxs size-7 min-w-0 corner-full p-zero"
                        variant={config.variant}
                      >
                        <Icon />
                      </Badge>
                      <div className="min-w-0 flex-1 space-y-xs">
                        <div className="flex flex-col gap-xs sm:flex-row sm:items-center sm:justify-between">
                          <p className="font-medium">{label}</p>
                          <p className="text-muted-foreground shrink-0 text-body-s">
                            {formatRelativeTime(entry.createdAt, locale)}
                          </p>
                        </div>
                        <p className="text-muted-foreground text-body-m">
                          {t("byActor", { actor })}
                        </p>
                        <p className="text-muted-foreground text-body-s">
                          <ClockSolidIcon className="mr-xs inline size-3" />
                          {formatWrittenDate(entry.createdAt, timezone, "dateTime", formatLocale)}
                        </p>
                        {reservationId ? (
                          <Link
                            href={`/dashboard/reservations/${reservationId}`}
                            className="text-primary inline-flex text-body-m hover:underline"
                          >
                            {t("viewReservation")}
                          </Link>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          ) : null}
        </DrawerPanel>
      </DrawerPopup>
    </Drawer>
  );
};
