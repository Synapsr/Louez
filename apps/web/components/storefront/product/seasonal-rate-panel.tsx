"use client";

import { useState } from "react";

import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Button,
  Drawer,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
  DrawerTrigger,
} from "@louez/ui";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { useMediaQuery } from "@/hooks/use-media-query";
import {
  formatSeasonDateRange,
  type StorefrontSeasonalRate,
} from "@/lib/utils/util.storefront-seasonal-pricing";

import { RateRows } from "./rate-rows";

const MAX_VISIBLE_ROWS = 6;

interface SeasonalRatePanelProps {
  rate: StorefrontSeasonalRate;
}

/** One season's rate grid inside its tab panel, open immediately without an accordion. */
export const SeasonalRatePanel = ({ rate }: SeasonalRatePanelProps) => {
  const t = useTranslations("storefront");
  const { intl: locale } = useFormatLocale();
  const [isOpen, setIsOpen] = useState(false);
  const isSidePanel = useMediaQuery("(min-width: 1024px)");

  const base = rate.rows.find((row) => row.id === "__base__");
  const hasHiddenRows = rate.rows.length > MAX_VISIBLE_ROWS;
  const visibleRows = hasHiddenRows ? rate.rows.slice(0, MAX_VISIBLE_ROWS) : rate.rows;
  const seasonLabel = rate.name ?? t("seasonalPricing.baseSeason");
  const dateRangeLabel =
    rate.startDate && rate.endDate
      ? formatSeasonDateRange(rate.startDate, rate.endDate, locale)
      : t("seasonalPricing.outsideSeasons");

  return (
    <Drawer open={isOpen} onOpenChange={setIsOpen} position={isSidePanel ? "right" : "bottom"}>
      <div className="flex flex-col gap-m pt-l">
        <p className="text-body-s text-muted-foreground">{dateRangeLabel}</p>
        <RateRows rows={visibleRows} comparisonPeriodMinutes={base?.periodMinutes} />
        {hasHiddenRows ? (
          <DrawerTrigger
            render={<Button type="button" variant="ghost" size="sm" className="self-start" />}
          >
            {t("product.tieredPricing.viewAllRates", { count: rate.rows.length })}
            <ArrowRight />
          </DrawerTrigger>
        ) : null}
      </div>
      <DrawerPopup variant="inset" showCloseButton className="lg:max-w-md">
        <DrawerHeader>
          <DrawerTitle>{seasonLabel}</DrawerTitle>
        </DrawerHeader>
        <DrawerPanel>
          <p className="mb-l text-body-s text-muted-foreground">{dateRangeLabel}</p>
          <RateRows rows={rate.rows} comparisonPeriodMinutes={base?.periodMinutes} />
        </DrawerPanel>
      </DrawerPopup>
    </Drawer>
  );
};
