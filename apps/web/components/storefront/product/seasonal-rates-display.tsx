"use client";

import { useTranslations } from "next-intl";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
} from "@louez/ui";

import { SeasonSwatch } from "@/components/storefront/ui/season-swatch";
import { useStoreTimezone } from "@/contexts/store-context";
import { usePricingNow } from "@/hooks/use-pricing-now";
import type { StorefrontProductPricing } from "@/lib/storefront/storefront.types";
import {
  getStorefrontSeasonalRates,
  resolveDefaultSeasonalRateId,
} from "@/lib/utils/util.storefront-seasonal-pricing";

import { SeasonalRatePanel } from "./seasonal-rate-panel";

export const SeasonalRatesDisplay = ({ product }: { product: StorefrontProductPricing }) => {
  const t = useTranslations("storefront.seasonalPricing");
  const timezone = useStoreTimezone();
  const now = usePricingNow();
  const rates = getStorefrontSeasonalRates(product, { timezone, now });
  const defaultSeasonId = resolveDefaultSeasonalRateId(rates, { timezone, now });

  if (rates.length === 0 || !defaultSeasonId) return null;

  return (
    <Card data-seasonal-rates>
      <CardHeader>
        <CardTitle className="text-body-l font-heavy">{t("title")}</CardTitle>
        <p className="text-body-m text-muted-foreground">{t("description")}</p>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue={defaultSeasonId}>
          {/* Seasons wrap onto more rows rather than scroll sideways: a
              clipped last tab gave no cue that more seasons existed. The
              pill variant, because the underline only tracks a single row. */}
          <TabsList className="w-full flex-wrap justify-start">
            {rates.map((rate) => (
              <TabsTab key={rate.id} value={rate.id} className="grow-0 gap-m">
                <SeasonSwatch toneIndex={rate.toneIndex} />
                <span>{rate.name ?? t("baseSeason")}</span>
              </TabsTab>
            ))}
          </TabsList>
          {rates.map((rate) => (
            <TabsPanel key={rate.id} value={rate.id}>
              <SeasonalRatePanel rate={rate} />
            </TabsPanel>
          ))}
        </Tabs>
      </CardContent>
    </Card>
  );
};
